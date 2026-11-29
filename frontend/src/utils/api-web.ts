/**
 * Web (Cloudflare Workers) バックエンドAPI実装
 */
import { Temporal } from "temporal-polyfill";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";
const SESSION_TOKEN_KEY = "bookie_session_token";

// ============================================================
// Helper Functions
// ============================================================

/// localStorage からセッショントークンを取得する純粋関数
const getSessionToken = (): string | null =>
  localStorage.getItem(SESSION_TOKEN_KEY);

/// Authorization: Bearer ヘッダー付きで fetch する関数
/// Cookie方式はクロスオリジン（pages.dev → workers.dev）で動作しないため Bearer Token を使用
const fetchWithCredentials = (
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> => {
  const token = getSessionToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(input, { ...init, headers });
};

const handleResponse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `HTTP ${response.status}`);
  }
  const text = await response.text();
  if (response.status === 204 || text.length === 0) {
    // No Content
    return undefined as unknown as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch (e) {
    throw new Error("Failed to parse JSON response");
  }
};

// ============================================================
// Book API
// ============================================================

/** ISBN、ISDN (数字とハイフンだけ、ISDN 接頭辞可) なら ISBN 検索、それ以外はタイトル、著者の部分一致検索 */
export const searchBooksByISBN = async (term: string): Promise<Book[]> => {
  const trimmed = term.trim();
  const digits = trimmed.replace(/^ISDN/i, "").replace(/\D/g, "");
  const body = /^(ISDN)?[\d-]+$/i.test(trimmed)
    ? { isbn: digits }
    : { q: trimmed };
  if (!trimmed || (body.isbn !== undefined && !digits)) {
    return [];
  }

  try {
    const response = await fetchWithCredentials(
      `${API_BASE}/api/books/search`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const books = await handleResponse<Book[]>(response);
    return books.map((book) => ({
      ...book,
      pageCount: book.pageCount,
      seriesTitle: book.seriesTitle ?? undefined,
      year: book.year || undefined,
      createdAt: book.createdAt
        ? Temporal.PlainDateTime.from(book.createdAt)
        : null,
    }));
  } catch (error) {
    console.error("Error searching books via backend", error);
    return [];
  }
};

export const scanBarcodeISBN = async (_imageData: string): Promise<string> => {
  // Web版ではバーコードスキャン機能は未実装
  // フロントエンドで直接実装するか、サーバーサイドで実装する必要がある
  console.warn("Barcode scanning is not implemented for web backend");
  throw new Error("バーコードスキャン機能はWeb版では未対応です");
};

// ============================================================
// Database Operations
// ============================================================

/** 本を本棚に追加する。isbn が 0 の本は ISBN なしの手入力登録で、サーバーが内部 ID を振って返す */
export const addBook = async (
  book: Omit<Book, "createdAt"> | Book,
): Promise<Book> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/books`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...book, year: book.year ?? 0 }),
  });
  return handleResponse<Book>(response);
};

/** 表紙画像として登録できる形式とサイズ (backend と同じ) */
export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const COVER_MAX_BYTES = 2 * 1024 * 1024;

/** 表紙が未登録の本に画像を登録する。登録された表紙の URL を返す */
export const uploadBookCover = async (
  isbn: number,
  file: Blob,
): Promise<string> => {
  const response = await fetchWithCredentials(
    `${API_BASE}/api/books/${isbn}/cover`,
    { method: "PUT", headers: { "Content-Type": file.type }, body: file },
  );
  const book = await handleResponse<{ imageUrl: string }>(response);
  return book.imageUrl;
};

export const addReadingLog = async (readingLog: ReadingLog): Promise<void> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/reading-logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(readingLog),
  });
  await handleResponse<void>(response);
};

export const addLaps = async (
  readingLog: ReadingLog,
  laps: Lap[],
): Promise<void> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/laps`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ readingLog, laps }),
  });
  await handleResponse<void>(response);
};

export const selectBooks = async (query: Query): Promise<Book[]> => {
  const params = new URLSearchParams();
  if (query.isbn) params.set("isbn", query.isbn.toString());

  const response = await fetchWithCredentials(
    `${API_BASE}/api/books?${params.toString()}`,
  );
  const books = await handleResponse<Book[]>(response);
  return books;
};

export const selectReadingLogs = async (
  query: Query,
): Promise<ReadingLog[]> => {
  const params = new URLSearchParams();
  if (query.isbn) params.set("isbn", query.isbn.toString());
  if (query.id) params.set("id", query.id);

  const response = await fetchWithCredentials(
    `${API_BASE}/api/reading-logs?${params.toString()}`,
  );
  const readingLogs = await handleResponse<ReadingLog[]>(response);
  return readingLogs.map((log) => ({
    ...log,
    createdAt: Temporal.PlainDateTime.from(log.createdAt),
  }));
};

export const selectLaps = async (readingLog: ReadingLog): Promise<Lap[]> => {
  const params = new URLSearchParams();
  if (readingLog.id) params.set("reading_log_id", readingLog.id);

  const response = await fetchWithCredentials(
    `${API_BASE}/api/laps?${params.toString()}`,
  );
  const laps = await handleResponse<Lap[]>(response);
  return laps.map((lap) => ({
    ...lap,
    createdAt: lap.createdAt
      ? Temporal.PlainDateTime.from(lap.createdAt)
      : undefined,
  }));
};

export const deleteBooks = async (query: Query): Promise<void> => {
  const params = new URLSearchParams();
  if (query.isbn) params.set("isbn", query.isbn.toString());

  const response = await fetchWithCredentials(
    `${API_BASE}/api/books?${params.toString()}`,
    {
      method: "DELETE",
    },
  );
  await handleResponse<void>(response);
};

export const deleteReadingLogs = async (query: Query): Promise<void> => {
  const params = new URLSearchParams();
  if (query.id) params.set("id", query.id);

  const response = await fetchWithCredentials(
    `${API_BASE}/api/reading-logs?${params.toString()}`,
    { method: "DELETE" },
  );
  await handleResponse<void>(response);
};

export const deleteLap = async (id: String): Promise<void> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/laps/${id}`, {
    method: "DELETE",
  });
  await handleResponse<void>(response);
};

export const exportDatabase = async (): Promise<string> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/export`);
  const result = await handleResponse<{ data: string }>(response);
  return result.data;
};

// ============================================================
// Timer Operations
// ============================================================

// --- LocalStorage helpers for timer state ---

const TIMER_STORAGE_KEY = "lapnote-timer-state";

interface TimerLocalState {
  sessionId: string | null;
  serverStartTime: string | null; // ISO 8601 from backend
  localStartTimestamp: number | null; // Date.now() at start
  accumulatedMs: number; // accumulated ms from previous start/stop cycles
  isRunning: boolean;
  laps: Lap[];
}

const defaultTimerState: TimerLocalState = {
  sessionId: null,
  serverStartTime: null,
  localStartTimestamp: null,
  accumulatedMs: 0,
  isRunning: false,
  laps: [],
};

// LocalStorageからタイマー状態を読み込む。エラーがあればデフォルト状態を返す。
const loadTimerState = (): TimerLocalState => {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return { ...defaultTimerState };
    return JSON.parse(raw) as TimerLocalState;
  } catch {
    return { ...defaultTimerState };
  }
};

// タイマー状態をLocalStorageに保存する
const saveTimerState = (state: TimerLocalState) => {
  localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
};

const clearTimerState = () => {
  localStorage.removeItem(TIMER_STORAGE_KEY);
};

// State; internal interval id for tick
let _tickInterval: ReturnType<typeof setInterval> | null = null;
// State; ティックコールバック関数。タイマー状態の変化をUIに伝えるために使用される。
let _tickCallback: ((tick: TimerTick) => void) | null = null;

const _makeTick = (state: TimerLocalState) => {
  if (!_tickCallback) return;
  const elapsedMs = computeElapsedMs(state);
  const elapsedSec = Math.floor(elapsedMs / 1000);
  _tickCallback({
    elapsed: elapsedMs,
    h: Math.floor(elapsedSec / 3600),
    m: Math.floor((elapsedSec % 3600) / 60),
    s: elapsedSec % 60,
    isRunning: state.isRunning,
  });
};

// 200msごとにLocalStorageからタイマー状態を読み込み、
// コールバックとして経過時間を渡すループを開始する。
// 状態の変更はstartTimer/stopTimer内で行われる。
const startTickLoop = () => {
  stopTickLoop();
  const timerState = loadTimerState();
  _tickInterval = setInterval(() => _makeTick(timerState), 200);
};

// タイマーのティックループを停止する。startTimer/stopTimer内で呼び出される。
const stopTickLoop = () => {
  if (_tickInterval !== null) {
    clearInterval(_tickInterval);
    _tickInterval = null;
  }
};

const computeElapsedMs = (state: TimerLocalState): number => {
  let elapsed = state.accumulatedMs;
  if (state.isRunning && state.localStartTimestamp !== null) {
    elapsed += Date.now() - state.localStartTimestamp;
  }
  return Math.max(elapsed, 0);
};

export const startTimer = async (): Promise<void> => {
  const state = loadTimerState();

  // すでに実行中のセッションがあれば何もしない
  if (state.isRunning && state.sessionId) return;

  // 停止したセッションがあれば再開する
  if (!state.isRunning && state.sessionId) {
    // backendに再開を通知
    try {
      await fetchWithCredentials(
        `${API_BASE}/api/timer/sessions/${state.sessionId}/resume`,
        { method: "PATCH" },
      );
    } catch (e) {
      console.error("Failed to resume session on backend", e);
    }

    // ローカル状態を更新してティックループ開始
    state.localStartTimestamp = Temporal.Now.instant().epochMilliseconds;
    state.isRunning = true;
    saveTimerState(state);
    startTickLoop();
    return;
  }

  // 停止中でセッションもない場合は新規作成
  try {
    // セッション作成APIを呼び出し、サーバー側で生成したセッションIDと開始時刻を受け取る。
    const response = await fetchWithCredentials(
      `${API_BASE}/api/timer/sessions`,
      { method: "POST" },
    );
    const data = await handleResponse<TimerSessionResponse>(response);

    const newState: TimerLocalState = {
      sessionId: data.id,
      serverStartTime: data.startTime,
      localStartTimestamp: Temporal.Now.instant().epochMilliseconds,
      accumulatedMs: 0,
      isRunning: true,
      laps: [],
    };
    saveTimerState(newState);
    startTickLoop();
  } catch (error) {
    console.error("Failed to start timer session", error);
    throw error;
  }
};

export const stopTimer = async (): Promise<void> => {
  // タイマーStateをLocalStorageから読み込む。
  const state = loadTimerState();

  // セッションがなければ何もしない
  if (!state.sessionId) return;

  // タイマーが実行中であれば、経過時間をaccumulatedMsに加算して停止状態にする。
  if (state.isRunning && state.localStartTimestamp !== null) {
    state.accumulatedMs +=
      Temporal.Now.instant().epochMilliseconds - state.localStartTimestamp;
  }
  state.localStartTimestamp = null;
  state.isRunning = false;
  saveTimerState(state);
  stopTickLoop();

  // バックエンドに停止を通知
  try {
    await fetchWithCredentials(
      `${API_BASE}/api/timer/sessions/${state.sessionId}/stop`,
      { method: "PATCH" },
    );
  } catch (e) {
    console.error("Failed to stop session on backend", e);
  }

  // 停止後のティックを発行してUIを更新
  if (_tickCallback) {
    const elapsed = computeElapsedMs(state);
    const totalSec = Math.floor(elapsed / 1000);
    _tickCallback({
      elapsed,
      h: Math.floor(totalSec / 3600),
      m: Math.floor((totalSec % 3600) / 60),
      s: totalSec % 60,
      isRunning: false,
    });
  }
};

export const resetTimer = async (): Promise<void> => {
  // UI更新のループを停止する。
  stopTickLoop();

  // backendにセッション削除を通知してからローカル状態をクリアする。
  const state = loadTimerState();
  if (state.sessionId) {
    // Delete on backend
    try {
      await fetchWithCredentials(`${API_BASE}/api/timer/sessions`, {
        method: "DELETE",
      });
    } catch (e) {
      console.error("Failed to reset session on backend", e);
    }
  }

  clearTimerState();

  // UIをリセット後の状態に更新
  if (_tickCallback) {
    _tickCallback({ elapsed: 0, h: 0, m: 0, s: 0, isRunning: false });
  }
};

export const getTimer = async (): Promise<TimerTick> => {
  const state = loadTimerState();
  const elapsed = computeElapsedMs(state);
  const totalSec = Math.floor(elapsed / 1000);
  return {
    elapsed,
    h: Math.floor(totalSec / 3600),
    m: Math.floor((totalSec % 3600) / 60),
    s: totalSec % 60,
    isRunning: state.isRunning,
  };
};

export const getTimerLaps = async (): Promise<Lap[]> => {
  const state = loadTimerState();
  return state.laps;
};

export const timerLap = async (note: string, refPage: number): Promise<Lap> => {
  const state = loadTimerState();
  const elapsedMs = computeElapsedMs(state);

  const lap: Lap = {
    elapsedMs,
    note,
    refPage,
  };

  state.laps = [...state.laps, lap];
  saveTimerState(state);

  return lap;
};

export const onTimerTick = async (
  cb: (tick: TimerTick) => void,
): Promise<() => Promise<void>> => {
  _tickCallback = cb;

  // Restore state: if running, restart tick loop
  const state = loadTimerState();

  // Attempt to restore from backend on init
  try {
    const response = await fetchWithCredentials(
      `${API_BASE}/api/timer/sessions/current`,
    );
    const serverSession = await handleResponse<TimerSessionResponse | null>(
      response,
    );

    if (serverSession && serverSession.id) {
      // Server has an active session
      if (!state.sessionId || state.sessionId !== serverSession.id) {
        // Local state is out of sync — use server as source of truth
        const now = Date.now();

        // サーバの durationSec は停止時間を除いた経過秒。
        // 実行中は現在時刻から数え直し、停止中は accumulatedMs のまま止める。
        const restoredState: TimerLocalState = {
          sessionId: serverSession.id,
          serverStartTime: serverSession.startTime,
          localStartTimestamp: serverSession.isRunning ? now : null,
          accumulatedMs: (serverSession.durationSec ?? 0) * 1000,
          isRunning: serverSession.isRunning,
          laps: state.laps.length > 0 ? state.laps : [],
        };
        saveTimerState(restoredState);
      }
    }
  } catch (e) {
    console.warn("Failed to restore timer session from backend", e);
  }

  // Read (possibly updated) state
  const latestState = loadTimerState();
  if (latestState.isRunning) {
    startTickLoop();
  }

  // Emit initial tick
  const elapsed = computeElapsedMs(latestState);
  const totalSec = Math.floor(elapsed / 1000);
  cb({
    elapsed,
    h: Math.floor(totalSec / 3600),
    m: Math.floor((totalSec % 3600) / 60),
    s: totalSec % 60,
    isRunning: latestState.isRunning,
  });

  return async () => {
    _tickCallback = null;
    stopTickLoop();
  };
};

// ============================================================
// Timer Session Save (used by handleSave in useLapnoteTimer)
// ============================================================

export const saveTimerSession = async (
  isbn: number,
  firstPage: number,
  lastPage: number,
  rating: number,
  laps: Lap[],
): Promise<TimerSessionSaveResponse> => {
  const state = loadTimerState();
  if (!state.sessionId) {
    throw new Error("No active timer session to save");
  }

  const response = await fetchWithCredentials(
    `${API_BASE}/api/timer/sessions/${state.sessionId}/save`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isbn,
        firstPage,
        lastPage,
        rating,
        laps: laps.map((l) => ({
          elapsedMs: l.elapsedMs,
          note: l.note,
          refPage: l.refPage,
        })),
      }),
    },
  );

  const result = await handleResponse<TimerSessionSaveResponse>(response);

  // Clear local state after successful save
  clearTimerState();
  stopTickLoop();

  if (_tickCallback) {
    _tickCallback({ elapsed: 0, h: 0, m: 0, s: 0, isRunning: false });
  }

  return result;
};

// ============================================================
// API Token Management (ログインセッションからのみ操作できる)
// ============================================================

export type TokenScope = "read" | "write" | "export";

export interface ApiTokenInfo {
  id: string;
  name: string;
  /** 一覧で見分けるための先頭数文字 (秘密ではない) */
  prefix: string;
  scopes: TokenScope[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
}

/** 発行直後だけ返る。`token` が平文で、再取得はできない。 */
export interface IssuedApiToken extends ApiTokenInfo {
  token: string;
}

export interface NewApiTokenInput {
  name: string;
  scopes: TokenScope[];
  /** 省略で無期限 */
  expiresInDays?: number;
}

/// API のエラー本文 (`{"error": {"message": ...}}`) から表示用メッセージを取り出す
export const apiErrorMessage = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const message = JSON.parse(raw)?.error?.message;
    if (typeof message === "string") return message;
  } catch {
    // JSON でなければそのまま表示する
  }
  return raw;
};

export const listApiTokens = async (): Promise<ApiTokenInfo[]> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/tokens`);
  const body = await handleResponse<{ items: ApiTokenInfo[] }>(response);
  return body.items;
};

export const createApiToken = async (
  input: NewApiTokenInput,
): Promise<IssuedApiToken> => {
  const response = await fetchWithCredentials(`${API_BASE}/api/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<IssuedApiToken>(response);
};

export const revokeApiToken = async (id: string): Promise<void> => {
  const response = await fetchWithCredentials(
    `${API_BASE}/api/tokens/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
  await handleResponse<void>(response);
};
