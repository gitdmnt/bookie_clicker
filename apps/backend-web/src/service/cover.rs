//! 書誌登録時に表紙 URL を確定する。
//!
//! NDL のサムネイルは、サムネイル未登録の本だと 404 になる。404 のときだけ openBD の表紙を探し、
//! どちらも無ければ `image_url` を空にする (画面側はタイトルの頭文字を出す)。
//! 404 以外の失敗 (403 や通信エラー) は表紙の有無を判定できないので NDL の URL のまま残す。

use bookie_core::domain::Book;
use bookie_core::ports::HttpClient;

pub async fn resolve_covers<H: HttpClient>(http: &H, books: &mut [Book]) {
    for b in books.iter_mut() {
        if b.isbn == 0 || !b.image_url.contains("ndlsearch.ndl.go.jp/thumbnail/") {
            continue;
        }
        let missing = match http.get_text(&b.image_url).await {
            Ok(_) => false,
            Err(e) => e.ends_with(": 404"),
        };
        if missing {
            b.image_url = openbd_cover(http, b.isbn).await.unwrap_or_default();
        }
    }
}

async fn openbd_cover<H: HttpClient>(http: &H, isbn: u64) -> Option<String> {
    let text = http
        .get_text(&format!("https://api.openbd.jp/v1/get?isbn={isbn}"))
        .await
        .ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    let cover = v.get(0)?.get("summary")?.get("cover")?.as_str()?;
    (!cover.is_empty()).then(|| cover.to_string())
}
