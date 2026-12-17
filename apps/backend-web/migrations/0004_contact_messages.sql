-- 問い合わせフォーム (/contact) から届いた問い合わせ。管理画面で新しい順に読む。
-- user_id は送ったときにログインしていた利用者。未ログインは NULL。利用者が消えても問い合わせは残す。
CREATE TABLE IF NOT EXISTS contact_messages (
    id TEXT PRIMARY KEY NOT NULL,           -- ULID
    email TEXT NOT NULL,                    -- 返信先
    body TEXT NOT NULL,
    user_id TEXT,
    created_at TEXT NOT NULL,               -- ISO 8601
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at ON contact_messages(created_at);
