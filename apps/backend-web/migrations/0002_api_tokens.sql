-- 個人用 API トークン。平文は保存せず、SHA-256 (hex) だけを持つ。
-- scopes はカンマ区切り (read, write, export)。revoked_at が入ったトークンは使えない。
CREATE TABLE IF NOT EXISTS api_tokens (
    id TEXT PRIMARY KEY NOT NULL,           -- ULID
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,        -- SHA-256 (hex)
    token_prefix TEXT NOT NULL,             -- 一覧表示用の先頭数文字 (秘密ではない)
    scopes TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT,                        -- NULL = 無期限
    last_used_at TEXT,
    revoked_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON api_tokens(user_id);
