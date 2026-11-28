/// 書誌・本棚・統計の元データを localStorage に載せる小さなキャッシュ。
/// キーにユーザー ID とバージョンを含め、読めないものは捨てる。トークン類は扱わない。
import { Temporal } from "temporal-polyfill";

const PREFIX = "bookie_cache:";
// スキーマを変えたら上げる。違うバージョンのエントリは読み込み時に捨てる。
const VERSION = 1;

let currentUser: string | null = null;

/// キャッシュの持ち主を切り替える。null の間は読み書きしない。
export const setCacheUser = (id: string | null): void => {
  currentUser = id;
};

const keyOf = (name: string) => `${PREFIX}${currentUser}:${name}`;

// Temporal は JSON で文字列になるので、createdAt だけ戻す
const revive = (key: string, value: unknown) =>
  key === "createdAt" && typeof value === "string"
    ? Temporal.PlainDateTime.from(value)
    : value;

export const readCache = <T>(name: string): T | null => {
  if (!currentUser) return null;
  const key = keyOf(name);
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const entry = JSON.parse(raw, revive);
    if (entry?.v !== VERSION || entry.data == null) throw new Error("version");
    return entry.data as T;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
};

export const writeCache = (name: string, data: unknown): void => {
  if (!currentUser) return;
  try {
    localStorage.setItem(keyOf(name), JSON.stringify({ v: VERSION, data }));
  } catch {
    // 容量超過などは保存を諦めるだけでよい
  }
};

/// 現在のユーザーの指定エントリを消す (書き込み API の直後に使う)
export const invalidateCache = (...names: string[]): void => {
  if (!currentUser) return;
  for (const n of names) localStorage.removeItem(keyOf(n));
};

/// 全ユーザー分を消す (ログアウト・セッション無効時)
export const clearAllCache = (): void => {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
  }
};
