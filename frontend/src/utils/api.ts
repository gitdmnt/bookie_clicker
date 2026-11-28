/**
 * 統合API - Webバックエンドへのアクセス
 */
import * as WebAPI from "./api-web";
import { invalidateCache } from "./cache";

const api = WebAPI;

// 書き込み成功の直後に、元データのキャッシュを無効化する
const invalidating =
  <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    const result = await fn(...args);
    invalidateCache("books", "stats");
    return result;
  };

// ============================================================
// Book API
// ============================================================

export const searchBooksByISBN = api.searchBooksByISBN;
export const scanBarcodeISBN = api.scanBarcodeISBN;

// ============================================================
// Database Operations
// ============================================================

export const addBook = invalidating(api.addBook);
export const addReadingLog = invalidating(api.addReadingLog);
export const uploadBookCover = invalidating(api.uploadBookCover);
export const selectBooks = api.selectBooks;
export const selectReadingLogs = api.selectReadingLogs;
export const selectLaps = api.selectLaps;
export const deleteBooks = invalidating(api.deleteBooks);
export const deleteReadingLogs = invalidating(api.deleteReadingLogs);
export const deleteLap = invalidating(api.deleteLap);
export const exportDatabase = api.exportDatabase;

// ============================================================
// API Token Management
// ============================================================

export const listApiTokens = api.listApiTokens;
export const createApiToken = api.createApiToken;
export const revokeApiToken = api.revokeApiToken;
export const apiErrorMessage = api.apiErrorMessage;
export type {
  ApiTokenInfo,
  IssuedApiToken,
  NewApiTokenInput,
  TokenScope,
} from "./api-web";

// ============================================================
// Timer Operations
// ============================================================

export const startTimer = api.startTimer;
export const stopTimer = api.stopTimer;
export const resetTimer = api.resetTimer;
export const getTimer = api.getTimer;
export const getTimerLaps = api.getTimerLaps;
export const timerLap = api.timerLap;
export const onTimerTick = api.onTimerTick;
export const saveTimerSession = invalidating(api.saveTimerSession);

// ============================================================
// Other External APIs (環境非依存)
// ============================================================

export const fetchWikipediaData = async (title: string) => {
  const url = `https://ja.wikipedia.org/w/api.php?action=query&format=json&list=search&srsearch=${encodeURIComponent(
    title,
  )}`;
  const response = await fetch(url);
  const data = await response.json();
  const pages = data.query.search;
  return pages;
};

