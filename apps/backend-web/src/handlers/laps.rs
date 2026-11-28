use bookie_core::domain::{Lap, ReadingLog};
use worker::*;

use crate::db::database_from_ctx;
use crate::middleware::require_auth;
use crate::utils::errors::{bad_request, handle_db_error};

/// URLクエリパラメータからreading_log_idを抽出する純粋関数
fn extract_reading_log_id(query_pairs: Vec<(String, String)>) -> Option<String> {
    query_pairs
        .into_iter()
        .find(|(key, _)| key == "reading_log_id")
        .map(|(_, value)| value)
}

/// POST /api/laps - ラップを追加（バッチ）
pub async fn add_laps(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;
    #[derive(serde::Deserialize)]
    struct AddLapsRequest {
        #[serde(rename = "readingLog")]
        reading_log: ReadingLog,
        laps: Vec<Lap>,
    }

    let add_req: AddLapsRequest = req.json().await?;

    let db = database_from_ctx(&ctx)?;

    db.add_laps_with_user(add_req.reading_log, add_req.laps, &user.id)
        .await
        .map_err(handle_db_error)?;

    Response::ok("")
}

/// GET /api/laps?reading_log_id=abc - ラップを検索
pub async fn select_laps(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;
    let url = req.url()?;
    let query_pairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    let log_id = extract_reading_log_id(query_pairs)
        .ok_or_else(|| bad_request("Missing reading_log_id parameter"))?;

    let db = database_from_ctx(&ctx)?;

    let laps = db.find_laps(&user.id, &log_id).await.map_err(handle_db_error)?;

    Response::from_json(&laps)
}

/// DELETE /api/laps/:id - ラップを削除
pub async fn delete_lap(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;
    let id = ctx
        .param("id")
        .ok_or_else(|| bad_request("Missing id parameter"))?;

    let db = database_from_ctx(&ctx)?;

    db.delete_lap(&user.id, id)
        .await
        .map_err(handle_db_error)?;

    Response::ok("")
}

#[cfg(test)]
mod tests {
    use super::*;

    // ========================================
    // extract_reading_log_id のユニットテスト
    // ========================================

    #[test]
    fn extract_log_id_found() {
        let pairs = vec![("reading_log_id".to_string(), "log-123".to_string())];
        assert_eq!(
            extract_reading_log_id(pairs),
            Some("log-123".to_string())
        );
    }

    #[test]
    fn extract_log_id_not_found() {
        let pairs = vec![("other_key".to_string(), "value".to_string())];
        assert_eq!(extract_reading_log_id(pairs), None);
    }

    #[test]
    fn extract_log_id_empty_pairs() {
        assert_eq!(extract_reading_log_id(vec![]), None);
    }

    #[test]
    fn extract_log_id_multiple_params() {
        let pairs = vec![
            ("page".to_string(), "1".to_string()),
            ("reading_log_id".to_string(), "log-456".to_string()),
            ("limit".to_string(), "10".to_string()),
        ];
        assert_eq!(
            extract_reading_log_id(pairs),
            Some("log-456".to_string())
        );
    }
}
