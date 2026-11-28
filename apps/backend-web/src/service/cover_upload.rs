//! 表紙画像の手動登録。NDL にも openBD にも表紙が無い本や手入力の本のために、
//! ユーザーがアップロードした画像を R2 に保存し、`books_master.image_url` に配信 URL を入れる。
//!
//! 書誌マスタは全ユーザー共有なので、登録できるのは本棚にその本を持つユーザーだけで、
//! 既に表紙がある本は上書きできない。形式は Content-Type ではなく先頭バイトで判定する。

use async_trait::async_trait;

use super::*;

/// アップロードできる画像の最大サイズ (2 MB)
pub const MAX_COVER_BYTES: usize = 2 * 1024 * 1024;

/// 画像の保存先 (本番は R2、テストはメモリ)
#[async_trait(?Send)]
pub trait CoverStore {
    async fn put(&self, key: &str, content_type: &str, bytes: Vec<u8>) -> Result<(), String>;
    async fn delete(&self, key: &str) -> Result<(), String>;
}

/// 先頭バイトから (MIME, 拡張子) を判定する。jpeg / png / webp だけ通す。
pub fn sniff_image(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(("image/jpeg", "jpg"))
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some(("image/png", "png"))
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

/// 配信 URL (`GET /covers/{key}`)
pub fn cover_url(key: &str) -> String {
    format!("/covers/{}", key)
}

/// `{isbn}-{ulid}.{jpg|png|webp}` の形か。パスの細工を弾く。
pub fn is_valid_cover_key(key: &str) -> bool {
    let Some((stem, ext)) = key.rsplit_once('.') else {
        return false;
    };
    let Some((isbn, id)) = stem.split_once('-') else {
        return false;
    };
    matches!(ext, "jpg" | "png" | "webp")
        && !isbn.is_empty()
        && isbn.bytes().all(|b| b.is_ascii_digit())
        && !id.is_empty()
        && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

impl<'a, E: SqlExec> Service<'a, E> {
    /// 本の表紙を登録する。成功したら更新後の本を返す。
    pub async fn upload_cover<S: CoverStore>(
        &self,
        store: &S,
        isbn: u64,
        bytes: Vec<u8>,
    ) -> ServiceResult<LibraryBook> {
        self.require(Scope::Write)?;
        if bytes.is_empty() {
            return Err(bad("Image is empty"));
        }
        if bytes.len() > MAX_COVER_BYTES {
            return Err(ServiceError::PayloadTooLarge(
                "Image must be 2 MB or smaller".to_string(),
            ));
        }
        let (mime, ext) =
            sniff_image(&bytes).ok_or_else(|| bad("Image must be JPEG, PNG or WebP"))?;

        let book = self
            .repo
            .get_library_book(self.uid(), isbn)
            .await?
            .ok_or_else(|| ServiceError::NotFound("Book not found in your library".to_string()))?;
        if !book.image_url.is_empty() {
            return Err(ServiceError::Conflict(
                "This book already has a cover".to_string(),
            ));
        }

        let key = format!(
            "{}-{}.{}",
            isbn,
            ulid::Ulid::new().to_string().to_lowercase(),
            ext
        );
        store
            .put(&key, mime, bytes)
            .await
            .map_err(|e| ServiceError::Internal(format!("Cover upload failed: {}", e)))?;
        let changed = match self
            .repo
            .set_cover_if_empty(self.uid(), isbn, &cover_url(&key))
            .await
        {
            Ok(n) => n,
            Err(e) => {
                let _ = store.delete(&key).await;
                return Err(e.into());
            }
        };
        if changed == 0 {
            // 同時に別の人が先に登録した。保存した画像は使われないので消す。
            let _ = store.delete(&key).await;
            return Err(ServiceError::Conflict(
                "This book already has a cover".to_string(),
            ));
        }
        self.repo
            .get_library_book(self.uid(), isbn)
            .await?
            .ok_or_else(|| ServiceError::Internal("Book not found after upload".to_string()))
    }
}
