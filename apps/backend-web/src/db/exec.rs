//! SQL 実行の抽象化。
//!
//! 本番は D1、テストは SQLite (rusqlite) で同じ `Stmt` を実行する。
//! パラメータは必ず `Stmt` にまとめ、D1 へは 1 回の `bind` で渡す。
//! worker 0.7.4 の `D1PreparedStatement::bind` は渡した配列で全バインドを置き換えた
//! 新しい statement を返すため、1 個ずつ繰り返し呼ぶと最後の 1 個しか残らない。

use async_trait::async_trait;
use bookie_core::ports::DbError;
use worker::D1Database as WorkerD1;

#[derive(Debug, Clone, PartialEq)]
pub enum Param {
    Null,
    Text(String),
    Int(i64),
}

impl From<&str> for Param {
    fn from(v: &str) -> Self {
        Param::Text(v.to_string())
    }
}
impl From<String> for Param {
    fn from(v: String) -> Self {
        Param::Text(v)
    }
}
impl From<&String> for Param {
    fn from(v: &String) -> Self {
        Param::Text(v.clone())
    }
}
impl From<i64> for Param {
    fn from(v: i64) -> Self {
        Param::Int(v)
    }
}
impl From<u64> for Param {
    fn from(v: u64) -> Self {
        Param::Int(v as i64)
    }
}
impl From<u32> for Param {
    fn from(v: u32) -> Self {
        Param::Int(v as i64)
    }
}
impl From<u16> for Param {
    fn from(v: u16) -> Self {
        Param::Int(v as i64)
    }
}
impl From<u8> for Param {
    fn from(v: u8) -> Self {
        Param::Int(v as i64)
    }
}
impl<T: Into<Param>> From<Option<T>> for Param {
    fn from(v: Option<T>) -> Self {
        v.map(Into::into).unwrap_or(Param::Null)
    }
}

/// SQL とそのパラメータ一式
#[derive(Debug, Clone, PartialEq)]
pub struct Stmt {
    pub sql: String,
    pub params: Vec<Param>,
}

impl Stmt {
    pub fn new(sql: impl Into<String>, params: Vec<Param>) -> Self {
        Self {
            sql: sql.into(),
            params,
        }
    }
}

/// `p![a, b, c]` で `Vec<Param>` を作る
#[macro_export]
macro_rules! p {
    ($($x:expr),* $(,)?) => { vec![$($crate::db::exec::Param::from($x)),*] };
}

#[async_trait(?Send)]
pub trait SqlExec {
    /// 1 文を実行して全行を返す
    async fn query(&self, stmt: Stmt) -> Result<Vec<serde_json::Value>, DbError>;
    /// 複数文を 1 トランザクションで実行し、各文の変更行数を返す
    async fn batch(&self, stmts: Vec<Stmt>) -> Result<Vec<u64>, DbError>;
}

pub struct D1Exec {
    db: WorkerD1,
}

impl D1Exec {
    pub fn new(db: WorkerD1) -> Self {
        Self { db }
    }

    fn prepare(&self, stmt: &Stmt) -> Result<worker::D1PreparedStatement, DbError> {
        use worker::wasm_bindgen::JsValue;
        let values: Vec<JsValue> = stmt
            .params
            .iter()
            .map(|p| match p {
                Param::Null => JsValue::NULL,
                Param::Text(s) => JsValue::from_str(s),
                Param::Int(n) => JsValue::from_f64(*n as f64),
            })
            .collect();
        // 全パラメータを 1 回の bind で渡す
        self.db
            .prepare(&stmt.sql)
            .bind(&values)
            .map_err(|e| DbError::Query(format!("Failed to bind parameters: {:?}", e)))
    }
}

fn map_err(context: &str, e: worker::Error) -> DbError {
    let msg = e.to_string();
    if msg.contains("UNIQUE") {
        DbError::UniqueConstraint(format!("{}: {}", context, msg))
    } else {
        DbError::Query(format!("{}: {}", context, msg))
    }
}

#[async_trait(?Send)]
impl SqlExec for D1Exec {
    async fn query(&self, stmt: Stmt) -> Result<Vec<serde_json::Value>, DbError> {
        let result = self
            .prepare(&stmt)?
            .all()
            .await
            .map_err(|e| map_err("query failed", e))?;
        result
            .results::<serde_json::Value>()
            .map_err(|e| DbError::Query(format!("Failed to parse results: {:?}", e)))
    }

    async fn batch(&self, stmts: Vec<Stmt>) -> Result<Vec<u64>, DbError> {
        let prepared = stmts
            .iter()
            .map(|s| self.prepare(s))
            .collect::<Result<Vec<_>, _>>()?;
        let results = self
            .db
            .batch(prepared)
            .await
            .map_err(|e| map_err("batch failed", e))?;
        results
            .iter()
            .map(|r| {
                let meta = r
                    .meta()
                    .map_err(|e| DbError::Query(format!("Failed to read meta: {:?}", e)))?;
                Ok(meta.and_then(|m| m.changes).unwrap_or(0) as u64)
            })
            .collect()
    }
}
