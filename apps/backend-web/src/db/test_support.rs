//! テスト用の SqlExec 実装。D1 と同じ `Stmt` を SQLite (in-memory) で実行する。
//! スキーマは本番と同じ `schema.sql` を流す。

use std::cell::RefCell;

use async_trait::async_trait;
use bookie_core::ports::DbError;
use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde_json::{json, Value};

use super::exec::{Param, SqlExec, Stmt};

pub(crate) struct SqliteExec {
    pub(crate) conn: RefCell<Connection>,
    /// 実行された Stmt (placeholder 数とパラメータ数の一致を検証する)
    pub(crate) log: RefCell<Vec<Stmt>>,
}

impl SqliteExec {
    pub(crate) fn new() -> Self {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(include_str!("schema.sql")).unwrap();
        Self {
            conn: RefCell::new(conn),
            log: RefCell::new(Vec::new()),
        }
    }
}

fn to_sql(p: &Param) -> SqlValue {
    match p {
        Param::Null => SqlValue::Null,
        Param::Text(s) => SqlValue::Text(s.clone()),
        Param::Int(n) => SqlValue::Integer(*n),
    }
}

fn run_one(conn: &Connection, stmt: &Stmt) -> Result<(Vec<Value>, u64), DbError> {
    let mut prepared = conn
        .prepare(&stmt.sql)
        .map_err(|e| DbError::Query(e.to_string()))?;
    // D1 と同じく、placeholder 数とバインド数が違えばエラーにする
    if prepared.parameter_count() != stmt.params.len() {
        return Err(DbError::Query(format!(
            "Wrong number of parameter bindings: expected {}, got {}",
            prepared.parameter_count(),
            stmt.params.len()
        )));
    }
    let names: Vec<String> = prepared
        .column_names()
        .iter()
        .map(|s| s.to_string())
        .collect();
    let mut rows = Vec::new();
    let mut q = prepared
        .query(params_from_iter(stmt.params.iter().map(to_sql)))
        .map_err(|e| map(e))?;
    while let Some(row) = q.next().map_err(map)? {
        let mut obj = serde_json::Map::new();
        for (i, name) in names.iter().enumerate() {
            let v = match row.get_ref(i).unwrap() {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(f) => json!(f),
                ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                ValueRef::Blob(_) => Value::Null,
            };
            obj.insert(name.clone(), v);
        }
        rows.push(Value::Object(obj));
    }
    drop(q);
    drop(prepared);
    Ok((rows, conn.changes()))
}

fn map(e: rusqlite::Error) -> DbError {
    let m = e.to_string();
    if m.contains("UNIQUE") {
        DbError::UniqueConstraint(m)
    } else {
        DbError::Query(m)
    }
}

#[async_trait(?Send)]
impl SqlExec for SqliteExec {
    async fn query(&self, stmt: Stmt) -> Result<Vec<Value>, DbError> {
        self.log.borrow_mut().push(stmt.clone());
        run_one(&self.conn.borrow(), &stmt).map(|r| r.0)
    }

    async fn batch(&self, stmts: Vec<Stmt>) -> Result<Vec<u64>, DbError> {
        self.log.borrow_mut().extend(stmts.iter().cloned());
        let conn = self.conn.borrow();
        conn.execute_batch("BEGIN").unwrap();
        let mut changes = Vec::new();
        for s in &stmts {
            match run_one(&conn, s) {
                Ok((_, n)) => changes.push(n),
                Err(e) => {
                    conn.execute_batch("ROLLBACK").unwrap();
                    return Err(e);
                }
            }
        }
        conn.execute_batch("COMMIT").unwrap();
        Ok(changes)
    }
}
