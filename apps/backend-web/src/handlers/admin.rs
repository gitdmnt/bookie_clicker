use serde::Deserialize;
use worker::{Request, Response, RouteContext};

use super::{
    auth::{extract_user_from_request, is_admin},
    common::{error_response, read_json, read_query},
    covers::R2Store,
};
use crate::db::{
    exec::{D1Exec, Param, SqlExec},
    repo::Repo,
};
use crate::service::{cover_url, sniff_image, CoverStore, MAX_COVER_BYTES};
use crate::tri;

pub(super) async fn admin(req: &Request, ctx: &RouteContext<()>) -> Result<Repo<D1Exec>, Response> {
    let user = extract_user_from_request(req, ctx).await.map_err(|e| {
        let (status, _) = crate::utils::errors::error_status(&e);
        error_response(status, "unauthorized", "Authentication required")
    })?;
    let emails = ctx.env.secret("ADMIN_EMAILS").ok().map(|v| v.to_string());
    if !is_admin(&user.email, emails.as_deref()) {
        return Err(error_response(403, "forbidden", "Administrator required"));
    }
    let db = ctx
        .env
        .d1("DB")
        .map_err(|_| error_response(500, "internal_error", "Internal error"))?;
    Ok(Repo::new(D1Exec::new(db)))
}

#[derive(Deserialize)]
struct Query {
    #[serde(default)]
    q: String,
    #[serde(default)]
    offset: u32,
    #[serde(default = "page_size")]
    limit: u32,
}
fn page_size() -> u32 {
    30
}

pub async fn list(req: Request, ctx: RouteContext<()>) -> worker::Result<Response> {
    let repo = tri!(admin(&req, &ctx).await);
    let query: Query = tri!(read_query(&req));
    match repo
        .admin_list_books(&query.q, query.limit, query.offset)
        .await
    {
        Ok(books) => Response::from_json(&books),
        Err(_) => Ok(error_response(500, "internal_error", "Internal error")),
    }
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Patch {
    #[serde(default, deserialize_with = "present")]
    title: Option<String>,
    #[serde(default, deserialize_with = "present")]
    series_title: Option<String>,
    #[serde(default, deserialize_with = "present")]
    authors: Option<Vec<String>>,
    #[serde(default, deserialize_with = "present")]
    publisher: Option<String>,
    #[serde(default, deserialize_with = "present")]
    year: Option<u32>,
    #[serde(default, deserialize_with = "present")]
    page_count: Option<u32>,
    #[serde(default, deserialize_with = "present")]
    image_url: Option<String>,
}
fn present<'de, D: serde::Deserializer<'de>, T: Deserialize<'de>>(
    d: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}
impl Patch {
    fn fields(self) -> Result<Vec<(&'static str, Param)>, &'static str> {
        let mut f = Vec::new();
        if let Some(v) = self.title {
            if v.trim().is_empty() {
                return Err("Title is empty");
            }
            f.push(("title", v.into()));
        }
        if let Some(v) = self.series_title {
            f.push(("series_title", v.into()));
        }
        if let Some(v) = self.authors {
            f.push(("authors", serde_json::to_string(&v).unwrap().into()));
        }
        if let Some(v) = self.publisher {
            f.push(("publisher", v.into()));
        }
        if let Some(v) = self.year {
            if v != 0
                && !(1450..=chrono::Datelike::year(&chrono::Utc::now()).unsigned_abs() + 1)
                    .contains(&v)
            {
                return Err("Invalid year");
            }
            f.push(("year", v.into()));
        }
        if let Some(v) = self.page_count {
            if v > 10000 {
                return Err("Invalid page count");
            }
            f.push(("page_count", v.into()));
        }
        if let Some(v) = self.image_url {
            if !v.is_empty()
                && !v.starts_with("/covers/")
                && !worker::Url::parse(&v)
                    .is_ok_and(|url| url.scheme() == "https" && url.host_str().is_some())
            {
                return Err("Invalid image URL");
            }
            f.push(("image_url", v.into()));
        }
        Ok(f)
    }
}
fn isbn(ctx: &RouteContext<()>) -> Option<u64> {
    ctx.param("isbn").and_then(|s| s.parse().ok())
}

pub async fn patch(mut req: Request, ctx: RouteContext<()>) -> worker::Result<Response> {
    let repo = tri!(admin(&req, &ctx).await);
    let Some(isbn) = isbn(&ctx) else {
        return Ok(error_response(400, "bad_request", "Invalid ISBN"));
    };
    let patch: Patch = tri!(read_json(&mut req).await);
    let fields = match patch.fields() {
        Ok(f) => f,
        Err(e) => return Ok(error_response(400, "bad_request", e)),
    };
    match repo.admin_update_book(isbn, fields).await {
        Ok(0) => Ok(error_response(404, "not_found", "Book not found")),
        Ok(_) => match repo.find_master_book(isbn).await {
            Ok(Some(book)) => Response::from_json(&book),
            _ => Ok(error_response(500, "internal_error", "Internal error")),
        },
        Err(_) => Ok(error_response(500, "internal_error", "Internal error")),
    }
}

pub async fn cover(mut req: Request, ctx: RouteContext<()>) -> worker::Result<Response> {
    let repo = tri!(admin(&req, &ctx).await);
    let Some(isbn) = isbn(&ctx) else {
        return Ok(error_response(400, "bad_request", "Invalid ISBN"));
    };
    match repo.find_master_book(isbn).await {
        Ok(Some(_)) => (),
        Ok(None) => return Ok(error_response(404, "not_found", "Book not found")),
        Err(_) => return Ok(error_response(500, "internal_error", "Internal error")),
    }
    if req
        .headers()
        .get("Content-Length")?
        .and_then(|v| v.parse::<usize>().ok())
        .is_some_and(|n| n > MAX_COVER_BYTES)
    {
        return Ok(error_response(
            413,
            "payload_too_large",
            "Image must be 2 MB or smaller",
        ));
    }
    let bytes = match req.bytes().await {
        Ok(b) => b,
        Err(_) => return Ok(error_response(400, "bad_request", "Invalid image")),
    };
    if bytes.len() > MAX_COVER_BYTES {
        return Ok(error_response(
            413,
            "payload_too_large",
            "Image must be 2 MB or smaller",
        ));
    }
    let Some((mime, ext)) = sniff_image(&bytes) else {
        return Ok(error_response(
            400,
            "bad_request",
            "Image must be JPEG, PNG or WebP",
        ));
    };
    let store = R2Store(ctx.env.bucket("COVERS")?);
    match save_cover(&repo, &store, isbn, bytes, mime, ext).await {
        Ok(url) => Response::from_json(&serde_json::json!({"image_url": url})),
        Err(()) => Ok(error_response(500, "internal_error", "Internal error")),
    }
}

async fn save_cover<E: SqlExec, S: CoverStore>(
    repo: &Repo<E>,
    store: &S,
    isbn: u64,
    bytes: Vec<u8>,
    mime: &str,
    ext: &str,
) -> Result<String, ()> {
    let key = format!(
        "{}-{}.{}",
        isbn,
        ulid::Ulid::new().to_string().to_lowercase(),
        ext
    );
    store.put(&key, mime, bytes).await.map_err(|_| ())?;
    match repo
        .admin_update_book(isbn, vec![("image_url", cover_url(&key).into())])
        .await
    {
        Ok(1) => Ok(cover_url(&key)),
        _ => {
            let _ = store.delete(&key).await;
            Err(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[derive(Default)]
    struct Store(std::cell::RefCell<Vec<(String, Vec<u8>)>>);
    #[async_trait::async_trait(?Send)]
    impl CoverStore for Store {
        async fn put(&self, key: &str, _: &str, bytes: Vec<u8>) -> Result<(), String> {
            self.0.borrow_mut().push((key.to_owned(), bytes));
            Ok(())
        }
        async fn delete(&self, _: &str) -> Result<(), String> {
            Ok(())
        }
    }

    #[test]
    fn admin_cover_replaces_existing_cover() {
        use futures::executor::block_on;
        let repo = Repo::new(crate::db::test_support::SqliteExec::new());
        let book = bookie_core::domain::Book {
            isbn: 1,
            title: "book".into(),
            series_title: None,
            authors: vec![],
            publisher: "".into(),
            year: 0,
            page_count: 0,
            image_url: "/covers/old.png".into(),
            ndc: None,
            created_at: None,
        };
        let store = Store::default();
        block_on(async {
            repo.upsert_books_master(&[book]).await.unwrap();
            let bytes = b"\x89PNG\r\n\x1a\n".to_vec();
            let (mime, ext) = sniff_image(&bytes).unwrap();
            let url = save_cover(&repo, &store, 1, bytes.clone(), mime, ext)
                .await
                .unwrap();
            assert_ne!(url, "/covers/old.png");
            assert_eq!(
                repo.find_master_book(1).await.unwrap().unwrap().image_url,
                url
            );
            assert_eq!(store.0.borrow()[0].1, bytes);
        });
    }
    #[test]
    fn patch_validation() {
        for json in [
            r#"{"title":" "}"#,
            r#"{"year":100}"#,
            r#"{"page_count":10001}"#,
            r#"{"authors":[3]}"#,
            r#"{"image_url":"http://example.com"}"#,
        ] {
            assert!(serde_json::from_str::<Patch>(json)
                .map(|p| p.fields().is_err())
                .unwrap_or(true));
        }
        assert!(serde_json::from_str::<Patch>(
            r#"{"year":0,"page_count":0,"authors":[],"image_url":""}"#
        )
        .unwrap()
        .fields()
        .is_ok());
    }
}
