//! リポジトリのテスト。D1 と同じ `Stmt` を SQLite (in-memory) 上で実行する。
//! スキーマは本番と同じ `schema.sql` を流す。

use bookie_core::domain::{Book, Lap, ReadingLog};
use bookie_core::ports::{DbError, Filter, FilterValue, QueryBuilder};
use futures::executor::block_on;
use rusqlite::Connection;

use super::repo::Repo;
use super::test_support::SqliteExec;

// ---------------- fixtures ----------------

fn book(isbn: u64) -> Book {
    Book {
        isbn,
        title: format!("title {}", isbn),
        series_title: None,
        authors: vec!["author".to_string()],
        publisher: "pub".to_string(),
        year: 2020,
        page_count: 300,
        image_url: String::new(),
        ndc: None,
        created_at: None,
    }
}

fn log(isbn: u64, id: Option<&str>) -> ReadingLog {
    ReadingLog {
        id: id.map(|s| s.to_string()),
        isbn,
        created_at: "2026-01-01T00:00:00+00:00".to_string(),
        session_duration_sec: 600,
        page: [1, 20],
        rating: Some(4),
    }
}

fn lap(id: &str) -> Lap {
    Lap {
        id: Some(id.to_string()),
        elapsed_ms: 1000,
        note: Some("memo".to_string()),
        ref_page: Some(5),
        created_at: "2026-01-01T00:00:01+00:00".to_string(),
    }
}

fn uq(user: &str) -> QueryBuilder {
    QueryBuilder::new().filter(Filter::Eq(
        "user_id".to_string(),
        FilterValue::String(user.to_string()),
    ))
}

fn setup() -> Repo<SqliteExec> {
    let exec = SqliteExec::new();
    {
        let c = exec.conn.borrow();
        for u in ["alice", "bob"] {
            c.execute(
                "INSERT INTO users (id, google_id, email, created_at, last_login_at) VALUES (?1, ?1, ?1 || '@x', 'now', 'now')",
                [u],
            )
            .unwrap();
        }
    }
    Repo::new(exec)
}

fn count(repo: &Repo<SqliteExec>, table: &str) -> i64 {
    repo.exec_for_test()
        .conn
        .borrow()
        .query_row(&format!("SELECT COUNT(*) FROM {}", table), [], |r| r.get(0))
        .unwrap()
}

// ---------------- tests ----------------

#[test]
fn admin_list_patch_and_external_upsert() {
    let repo = setup();
    block_on(async {
        repo.upsert_books_master(&[book(1), book(2)]).await.unwrap();
        assert_eq!(
            repo.admin_list_books("author", 1, 0).await.unwrap().len(),
            1
        );
        assert_eq!(repo.admin_list_books("2", 10, 0).await.unwrap()[0].isbn, 2);
        repo.admin_update_book(
            1,
            vec![
                ("authors", "[\"fixed author\"]".into()),
                ("series_title", "fixed series".into()),
                ("year", 1999u32.into()),
            ],
        )
        .await
        .unwrap();
        assert_eq!(
            repo.admin_update_book(
                1,
                vec![
                    ("title", "corrected".into()),
                    ("page_count", 504u32.into()),
                    ("image_url", "/covers/1-manual.png".into())
                ]
            )
            .await
            .unwrap(),
            1
        );
        let mut incoming = book(1);
        incoming.title = "external".into();
        incoming.page_count = 5042;
        incoming.image_url = "https://example.com/cover".into();
        repo.upsert_books_master(&[incoming]).await.unwrap();
        let result = repo.find_master_book(1).await.unwrap().unwrap();
        assert_eq!(result.title, "corrected");
        assert_eq!(result.page_count, 504);
        assert_eq!(result.image_url, "/covers/1-manual.png");
        assert_eq!(result.authors, vec!["fixed author"]);
        assert_eq!(result.series_title.as_deref(), Some("fixed series"));
        assert_eq!(result.year, 1999);
        assert_eq!(
            repo.replace_external_cover(1, "https://old.example/cover", "/covers/stale.png")
                .await
                .unwrap(),
            0
        );
        assert_eq!(result.publisher, "pub");
        assert_eq!(
            repo.admin_update_book(1, vec![("image_url", "/covers/1-replaced.png".into())])
                .await
                .unwrap(),
            1
        );
        assert_eq!(
            repo.find_master_book(1).await.unwrap().unwrap().image_url,
            "/covers/1-replaced.png"
        );
    });
}

#[test]
fn every_executed_stmt_binds_all_placeholders() {
    // run_one が個数不一致をエラーにするので、全シナリオが通ること自体が検証になる
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        let id = repo
            .add_reading_log_with_user(log(1, None), "alice")
            .await
            .unwrap();
        repo.add_laps_with_user(log(1, Some(&id)), vec![lap("l1")], "alice")
            .await
            .unwrap();
        repo.find_books(uq("alice")).await.unwrap();
        repo.find_reading_logs(uq("alice")).await.unwrap();
        repo.find_laps("alice", &id).await.unwrap();
        repo.create_timer_session("alice").await.unwrap();
    });
    for s in repo.exec_for_test().log.borrow().iter() {
        let placeholders = s.sql.matches('?').count();
        assert_eq!(placeholders, s.params.len(), "{}", s.sql);
    }
}

#[test]
fn multi_condition_queries_use_all_params() {
    let repo = setup();
    block_on(async {
        for (u, i) in [("alice", 1), ("alice", 2), ("bob", 1)] {
            repo.add_book_with_user(book(i), u).await.unwrap();
        }
        let q = uq("alice").filter(Filter::Eq("isbn".into(), FilterValue::U64(2)));
        let books = repo.find_books(q).await.unwrap();
        assert_eq!(books.len(), 1);
        assert_eq!(books[0].isbn, 2);
        // 統計ページが依存する createdAt (user_books.added_at) が埋まる
        assert!(books[0].created_at.is_some());

        // user_id + isbn + id の 3 条件
        let a = repo
            .add_reading_log_with_user(log(1, Some("log-a")), "alice")
            .await
            .unwrap();
        repo.add_reading_log_with_user(log(2, Some("log-b")), "alice")
            .await
            .unwrap();
        repo.add_reading_log_with_user(log(1, Some("log-c")), "bob")
            .await
            .unwrap();
        let q = uq("alice")
            .filter(Filter::Eq("isbn".into(), FilterValue::U64(1)))
            .filter(Filter::Eq("id".into(), FilterValue::String(a.clone())));
        let logs = repo.find_reading_logs(q).await.unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].id.as_deref(), Some("log-a"));
        assert_eq!(logs[0].rating, Some(4));
        assert_eq!(repo.find_reading_logs(uq("alice")).await.unwrap().len(), 2);
    });
}

#[test]
fn duplicate_book_is_unique_error_and_rolls_back() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        let err = repo.add_book_with_user(book(1), "alice").await.unwrap_err();
        assert!(matches!(err, DbError::UniqueConstraint(_)));
        repo.add_book_with_user(book(1), "bob").await.unwrap();
    });
}

#[test]
fn delete_books_requires_isbn_and_only_touches_own_rows() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        repo.add_book_with_user(book(2), "alice").await.unwrap();
        repo.add_book_with_user(book(1), "bob").await.unwrap();

        // ISBN なしは拒否され、何も消えない
        assert!(repo.delete_books(uq("alice")).await.is_err());
        assert_eq!(count(&repo, "user_books"), 3);

        let q = uq("alice").filter(Filter::Eq("isbn".into(), FilterValue::U64(1)));
        assert_eq!(repo.delete_books(q).await.unwrap(), 1);
        assert_eq!(repo.find_books(uq("alice")).await.unwrap().len(), 1);
        assert_eq!(repo.find_books(uq("bob")).await.unwrap().len(), 1);
    });
}

#[test]
fn delete_reading_logs_requires_id_and_only_touches_own_rows() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        repo.add_book_with_user(book(1), "bob").await.unwrap();
        repo.add_reading_log_with_user(log(1, Some("a1")), "alice")
            .await
            .unwrap();
        repo.add_reading_log_with_user(log(1, Some("a2")), "alice")
            .await
            .unwrap();
        repo.add_reading_log_with_user(log(1, Some("b1")), "bob")
            .await
            .unwrap();

        // ID なしは拒否され、全件削除にならない
        assert!(repo.delete_reading_logs(uq("alice")).await.is_err());
        assert_eq!(count(&repo, "reading_logs"), 3);

        // 他人のログは消せない
        let q = uq("alice").filter(Filter::Eq("id".into(), FilterValue::String("b1".into())));
        assert_eq!(repo.delete_reading_logs(q).await.unwrap(), 0);
        assert_eq!(count(&repo, "reading_logs"), 3);

        let q = uq("alice").filter(Filter::Eq("id".into(), FilterValue::String("a1".into())));
        assert_eq!(repo.delete_reading_logs(q).await.unwrap(), 1);
        assert_eq!(count(&repo, "reading_logs"), 2);
    });
}

#[test]
fn reading_log_requires_owned_book() {
    let repo = setup();
    block_on(async {
        let err = repo
            .add_reading_log_with_user(log(9, None), "alice")
            .await
            .unwrap_err();
        assert_eq!(err, DbError::NotFound);
    });
}

#[test]
fn laps_are_scoped_to_log_owner() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        repo.add_book_with_user(book(1), "bob").await.unwrap();
        repo.add_reading_log_with_user(log(1, Some("a-log")), "alice")
            .await
            .unwrap();
        repo.add_reading_log_with_user(log(1, Some("b-log")), "bob")
            .await
            .unwrap();

        // 自分のログには追加できる (batch で複数)
        repo.add_laps_with_user(log(1, Some("a-log")), vec![lap("l1"), lap("l2")], "alice")
            .await
            .unwrap();
        assert_eq!(repo.find_laps("alice", "a-log").await.unwrap().len(), 2);

        // 他人のログへの追加は拒否され、何も書かれない
        let err = repo
            .add_laps_with_user(log(1, Some("a-log")), vec![lap("evil")], "bob")
            .await
            .unwrap_err();
        assert_eq!(err, DbError::NotFound);
        assert_eq!(count(&repo, "laps"), 2);

        // 他人のログのラップは取得できない
        assert!(repo.find_laps("bob", "a-log").await.unwrap().is_empty());

        // 他人のラップは削除できない
        assert_eq!(repo.delete_lap("bob", "l1").await.unwrap(), 0);
        assert_eq!(count(&repo, "laps"), 2);
        assert_eq!(repo.delete_lap("alice", "l1").await.unwrap(), 1);
        assert_eq!(count(&repo, "laps"), 1);
    });
}

#[test]
fn add_laps_creates_log_when_id_missing() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        repo.add_laps_with_user(log(1, None), vec![lap("l1")], "alice")
            .await
            .unwrap();
        assert_eq!(count(&repo, "reading_logs"), 1);
        assert_eq!(count(&repo, "laps"), 1);
        // 未所持の本ではログも作られない
        let err = repo
            .add_laps_with_user(log(2, None), vec![lap("l2")], "alice")
            .await
            .unwrap_err();
        assert_eq!(err, DbError::NotFound);
        assert_eq!(count(&repo, "laps"), 1);
    });
}

#[test]
fn upsert_books_master_batches_and_ignores_duplicates() {
    let repo = setup();
    block_on(async {
        repo.upsert_books_master(&[book(1), book(2)]).await.unwrap();
        repo.upsert_books_master(&[book(2), book(3)]).await.unwrap();
    });
    assert_eq!(count(&repo, "books_master"), 3);
}

#[test]
fn timer_save_is_atomic_and_not_repeatable() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        let s = repo.create_timer_session("alice").await.unwrap();
        // 進行中は二重に作られない
        assert_eq!(repo.create_timer_session("alice").await.unwrap().id, s.id);
        assert_eq!(count(&repo, "timer_sessions"), 1);

        // 他人のセッションは操作できない
        assert_eq!(
            repo.get_timer_session(&s.id, "bob").await.unwrap_err(),
            DbError::NotFound
        );

        let (log_id, _) = repo
            .save_timer_session(&s.id, "alice", 1, 1, 10, Some(5), vec![lap("t1")])
            .await
            .unwrap();
        assert_eq!(repo.find_laps("alice", &log_id).await.unwrap().len(), 1);

        let again = repo
            .save_timer_session(&s.id, "alice", 1, 1, 10, None, vec![lap("t2")])
            .await;
        assert!(again.is_err());
        assert_eq!(count(&repo, "reading_logs"), 1);
        assert_eq!(count(&repo, "laps"), 1);
    });
}

#[test]
fn timer_save_unowned_book_leaves_session_unsaved() {
    let repo = setup();
    block_on(async {
        let s = repo.create_timer_session("alice").await.unwrap();
        let err = repo
            .save_timer_session(&s.id, "alice", 99, 1, 10, None, vec![])
            .await
            .unwrap_err();
        assert_eq!(err, DbError::NotFound);
        assert!(
            !repo
                .get_timer_session(&s.id, "alice")
                .await
                .unwrap()
                .is_saved
        );
    });
}

#[test]
fn timer_running_session_duration_uses_now() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        let s = repo.create_timer_session("alice").await.unwrap();
        // 開始時刻を 100 秒前にずらす
        let start = (chrono::Utc::now() - chrono::Duration::seconds(100)).to_rfc3339();
        repo.exec_for_test()
            .conn
            .borrow()
            .execute("UPDATE timer_sessions SET start_time = ?1", [start])
            .unwrap();
        let (_, dur) = repo
            .save_timer_session(&s.id, "alice", 1, 1, 2, None, vec![])
            .await
            .unwrap();
        assert!((100..110).contains(&dur), "dur = {}", dur);
    });
}

fn shift_timer(repo: &Repo<SqliteExec>, start_ago: i64, stop_ago: Option<i64>) {
    let at = |s: i64| (chrono::Utc::now() - chrono::Duration::seconds(s)).to_rfc3339();
    repo.exec_for_test()
        .conn
        .borrow()
        .execute(
            "UPDATE timer_sessions SET start_time = ?1, stop_time = ?2",
            rusqlite::params![at(start_ago), stop_ago.map(at)],
        )
        .unwrap();
}

#[test]
fn timer_pause_resume_stop_excludes_paused_time() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        let s = repo.create_timer_session("alice").await.unwrap();
        assert_eq!(s.paused_ms, 0);
        // 開始 300 秒前、停止 100 秒前 (停止中)
        repo.stop_timer_session(&s.id, "alice").await.unwrap();
        shift_timer(&repo, 300, Some(100));
        let r = repo.resume_timer_session(&s.id, "alice").await.unwrap();
        assert!(r.stop_time.is_none());
        assert!(
            (100_000..102_000).contains(&r.paused_ms),
            "paused = {}",
            r.paused_ms
        );
        // 再開済みの再 resume は加算しない
        let r2 = repo.resume_timer_session(&s.id, "alice").await.unwrap();
        assert_eq!(r2.paused_ms, r.paused_ms);
        // 再度停止して保存: 300 - 100 = 約 200 秒
        let (_, dur) = repo
            .save_timer_session(&s.id, "alice", 1, 1, 2, None, vec![])
            .await
            .unwrap();
        assert!((199..=201).contains(&dur), "dur = {}", dur);
    });
}

#[test]
fn timer_legacy_row_without_paused_ms_still_works() {
    // 旧スキーマに ALTER TABLE ADD COLUMN だけ適用した既存行
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(
        "CREATE TABLE users (id TEXT PRIMARY KEY);
         CREATE TABLE timer_sessions (id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, start_time TEXT NOT NULL, stop_time TEXT, is_saved INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
         INSERT INTO timer_sessions VALUES ('t1','alice','2026-01-01T00:00:00+00:00','2026-01-01T00:10:00+00:00',0,'x','x');",
    )
    .unwrap();
    conn.execute_batch(include_str!(
        "../../migrations/0001_timer_sessions_paused_ms.sql"
    ))
    .unwrap();
    let paused: i64 = conn
        .query_row(
            "SELECT paused_ms FROM timer_sessions WHERE id='t1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(paused, 0);
}

#[test]
fn book_with_null_year_is_listed_and_searched() {
    let repo = setup();
    block_on(async {
        repo.add_book_with_user(book(1), "alice").await.unwrap();
        repo.exec_for_test()
            .conn
            .borrow()
            .execute("UPDATE books_master SET year = NULL WHERE isbn = 1", [])
            .unwrap();

        let books = repo.find_books(uq("alice")).await.unwrap();
        assert_eq!(books.len(), 1);
        assert_eq!(books[0].year, 0);
        let lib = repo.list_library_books("alice", None, None).await.unwrap();
        assert_eq!(lib.len(), 1);
        let found = repo
            .search_master_books(None, Some("title"), 10)
            .await
            .unwrap();
        assert_eq!(found.len(), 1);
        assert!(repo.find_master_book(1).await.unwrap().is_some());
    });
}

#[test]
fn contact_messages_are_listed_newest_first_with_sender() {
    let repo = setup();
    block_on(async {
        assert!(repo.admin_list_contact_messages().await.unwrap().is_empty());
        repo.create_contact_message("a@example.com", "古い", None, "2026-01-01T00:00:00+00:00")
            .await
            .unwrap();
        repo.create_contact_message(
            "b@example.com",
            "新しい\n2 行目",
            Some("alice"),
            "2026-01-02T00:00:00+00:00",
        )
        .await
        .unwrap();
        let list = repo.admin_list_contact_messages().await.unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].body, "新しい\n2 行目");
        assert_eq!(list[0].email, "b@example.com");
        assert_eq!(list[0].user_email.as_deref(), Some("alice@x"));
        assert_eq!(list[1].user_email, None);

        // 利用者が消えても問い合わせは残り、送り主だけ空になる
        repo.exec_for_test()
            .conn
            .borrow()
            .execute("DELETE FROM users WHERE id = 'alice'", [])
            .unwrap();
        let list = repo.admin_list_contact_messages().await.unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].user_email, None);
    });
}

#[test]
fn contact_migration_matches_schema() {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("CREATE TABLE users (id TEXT PRIMARY KEY);")
        .unwrap();
    conn.execute_batch(include_str!("../../migrations/0004_contact_messages.sql"))
        .unwrap();
    let columns = |c: &Connection| -> Vec<String> {
        c.prepare("SELECT name FROM pragma_table_info('contact_messages') ORDER BY cid")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    };
    let schema = SqliteExec::new();
    assert_eq!(columns(&conn), columns(&schema.conn.borrow()));
}
