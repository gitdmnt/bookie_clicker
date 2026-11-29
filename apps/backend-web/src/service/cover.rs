use super::{
    amazon,
    cover_upload::{cover_url, sniff_image, CoverStore, MAX_COVER_BYTES},
    Service,
};
use crate::api_token::Scope;
use crate::db::exec::SqlExec;
use bookie_core::domain::{is_isdn, is_manual_id, Book};
use bookie_core::ports::HttpClient;
use sha2::{Digest, Sha256};

pub(crate) fn allowed_url(url: &str) -> bool {
    let Ok(url) = worker::Url::parse(url) else {
        return false;
    };
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some(
                "www.hanmoto.com"
                    | "img.hanmoto.com"
                    | "m.media-amazon.com"
                    | "covers.openlibrary.org"
                    | "cover.openbd.jp"
                    | "books.google.com"
                    | "isdn.jp"
            )
        )
}

fn valid_dimensions(bytes: &[u8]) -> bool {
    imagesize::blob_size(bytes).is_ok_and(|size| size.width >= 16 && size.height >= 16)
}

fn candidates(book: &Book) -> Vec<String> {
    if is_manual_id(book.isbn) || book.image_url.starts_with("/covers/") {
        return vec![];
    }
    if is_isdn(book.isbn) {
        return if book.image_url.is_empty() {
            vec![]
        } else {
            vec![book.image_url.clone()]
        };
    }
    let mut urls = vec![format!("https://www.hanmoto.com/bd/img/{}.jpg", book.isbn)];
    if let Some(isbn10) = amazon::isbn10(book.isbn) {
        urls.push(format!(
            "https://m.media-amazon.com/images/P/{isbn10}.09.LZZZZZZZ.jpg"
        ));
    }
    urls.push(format!(
        "https://covers.openlibrary.org/b/isbn/{}-L.jpg?default=false",
        book.isbn
    ));
    if !book.image_url.is_empty() && !book.image_url.contains("ndlsearch.ndl.go.jp/thumbnail/") {
        urls.push(book.image_url.clone());
    }
    urls.push(format!(
        "https://books.google.com/books/content?vid=ISBN{}&printsec=frontcover&img=1&zoom=1",
        book.isbn
    ));
    urls
}

impl<E: SqlExec> Service<'_, E> {
    pub async fn cache_cover<H: HttpClient, S: CoverStore>(
        &self,
        http: &H,
        store: &S,
        book: &Book,
    ) {
        if self.require(Scope::Read).is_err() && self.require(Scope::Write).is_err() {
            return;
        }
        for url in candidates(book) {
            if !allowed_url(&url) {
                continue;
            }
            let bytes = match http.get_bytes(&url).await {
                Ok(bytes) if bytes.len() >= 1024 && bytes.len() <= MAX_COVER_BYTES => bytes,
                _ => continue,
            };
            let Some((mime, ext)) = sniff_image(&bytes).filter(|_| valid_dimensions(&bytes)) else {
                continue;
            };
            let hash = format!("{:x}", Sha256::digest(&bytes));
            let key = format!("{}-{}.{}", book.isbn, hash, ext);
            if store.put(&key, mime, bytes).await.is_err() {
                continue;
            }
            let _ = self
                .repo
                .replace_external_cover(book.isbn, &book.image_url, &cover_url(&key))
                .await;
            break;
        }
    }
}
