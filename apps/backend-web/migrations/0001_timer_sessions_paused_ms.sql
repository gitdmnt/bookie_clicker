-- timer_sessions に停止時間の累計 (ms) を追加する。
-- 旧コードが書いた既存行は DEFAULT 0 になり、従来どおりの計算結果になる。
ALTER TABLE timer_sessions ADD COLUMN paused_ms INTEGER NOT NULL DEFAULT 0;
