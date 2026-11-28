use super::exec::D1Exec;
use super::repo::Repo;

/// 本番用: D1 に接続したリポジトリ
pub type D1Database = Repo<D1Exec>;
