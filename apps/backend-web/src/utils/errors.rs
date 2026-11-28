use bookie_core::ports::DbError;
use worker::Error as WorkerError;

/// HTTP ステータス付きのエラーを作る。`lib.rs` のルーター出口でステータスに変換される。
pub fn http_error(status: u16, msg: impl Into<String>) -> WorkerError {
    WorkerError::Json((msg.into(), status))
}

pub fn unauthorized(msg: impl Into<String>) -> WorkerError {
    http_error(401, msg)
}

pub fn bad_request(msg: impl Into<String>) -> WorkerError {
    http_error(400, msg)
}

/// ルーターが返したエラーを (ステータス, メッセージ) に変換する。ステータスが無ければ 500。
pub fn error_status(err: &WorkerError) -> (u16, String) {
    match err {
        WorkerError::Json((msg, status)) => (*status, msg.clone()),
        other => (500, other.to_string()),
    }
}

/// DbErrorをWorkerErrorに変換
pub fn handle_db_error(err: DbError) -> WorkerError {
    match err {
        DbError::NotFound => http_error(404, "Not found"),
        DbError::UniqueConstraint(msg) => http_error(409, format!("Unique constraint: {}", msg)),
        DbError::Transaction(msg) => WorkerError::RustError(format!("Transaction error: {}", msg)),
        DbError::Query(msg) => WorkerError::RustError(format!("Query error: {}", msg)),
        DbError::Connection(msg) => WorkerError::RustError(format!("Connection error: {}", msg)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handle_not_found() {
        assert_eq!(
            error_status(&handle_db_error(DbError::NotFound)),
            (404, "Not found".to_string())
        );
    }

    #[test]
    fn handle_unique_constraint() {
        assert_eq!(
            error_status(&handle_db_error(DbError::UniqueConstraint(
                "duplicate key".to_string()
            ))),
            (409, "Unique constraint: duplicate key".to_string())
        );
    }

    #[test]
    fn handle_transaction_error() {
        let err = handle_db_error(DbError::Transaction("rollback".to_string()));
        assert_eq!(err.to_string(), "Transaction error: rollback");
        assert_eq!(error_status(&err).0, 500);
    }

    #[test]
    fn handle_query_error() {
        let err = handle_db_error(DbError::Query("syntax error".to_string()));
        assert_eq!(err.to_string(), "Query error: syntax error");
        assert_eq!(error_status(&err).0, 500);
    }

    #[test]
    fn handle_connection_error() {
        let err = handle_db_error(DbError::Connection("timeout".to_string()));
        assert_eq!(err.to_string(), "Connection error: timeout");
        assert_eq!(error_status(&err).0, 500);
    }

    #[test]
    fn http_helpers_carry_status() {
        assert_eq!(
            error_status(&unauthorized("no token")),
            (401, "no token".to_string())
        );
        assert_eq!(error_status(&bad_request("bad")), (400, "bad".to_string()));
    }
}
