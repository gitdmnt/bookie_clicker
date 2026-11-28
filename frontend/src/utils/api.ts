/**
 * 統合API - Webバックエンドへのアクセス
 */
import * as WebAPI from "./api-web";

const api = WebAPI;

// ============================================================
// Book API
// ============================================================

export const searchBooksByISBN = api.searchBooksByISBN;
export const scanBarcodeISBN = api.scanBarcodeISBN;

// ============================================================
// Database Operations
// ============================================================

export const addBook = api.addBook;
export const addReadingLog = api.addReadingLog;
export const uploadBookCover = api.uploadBookCover;
export const selectBooks = api.selectBooks;
export const selectReadingLogs = api.selectReadingLogs;
export const selectLaps = api.selectLaps;
export const deleteBooks = api.deleteBooks;
export const deleteReadingLogs = api.deleteReadingLogs;
export const deleteLap = api.deleteLap;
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
export const saveTimerSession = api.saveTimerSession;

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

