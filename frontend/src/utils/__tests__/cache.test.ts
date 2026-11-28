import { describe, it, expect, beforeEach } from "vitest";
import { Temporal } from "temporal-polyfill";
import {
  clearAllCache,
  invalidateCache,
  readCache,
  setCacheUser,
  writeCache,
} from "@/utils/cache";

describe("cache", () => {
  beforeEach(() => {
    localStorage.clear();
    setCacheUser("u1");
  });

  it("保存して読み戻せる (createdAt は Temporal に戻る)", () => {
    const createdAt = Temporal.PlainDateTime.from("2025-01-01T00:00");
    writeCache("books", [{ isbn: 1, createdAt }, { isbn: 2, createdAt: null }]);
    const got = readCache<{ isbn: number; createdAt: unknown }[]>("books")!;
    expect(got[0].createdAt).toBeInstanceOf(Temporal.PlainDateTime);
    expect(got[1].createdAt).toBeNull();
  });

  it("ユーザーごとに分かれる", () => {
    writeCache("books", [1]);
    setCacheUser("u2");
    expect(readCache("books")).toBeNull();
    setCacheUser("u1");
    expect(readCache("books")).toEqual([1]);
  });

  it("ユーザー未設定では保存も読み込みもしない", () => {
    setCacheUser(null);
    writeCache("books", [1]);
    expect(localStorage.length).toBe(0);
    expect(readCache("books")).toBeNull();
  });

  it("壊れたエントリとバージョン違いは捨てる", () => {
    writeCache("books", [1]);
    const key = localStorage.key(0)!;
    localStorage.setItem(key, "{broken");
    expect(readCache("books")).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();

    localStorage.setItem(key, JSON.stringify({ v: 999, data: [1] }));
    expect(readCache("books")).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("invalidate は指定エントリだけ、clearAll は全ユーザー分を消し、トークンは残す", () => {
    localStorage.setItem("bookie_session_token", "t");
    writeCache("books", [1]);
    writeCache("stats", [2]);
    invalidateCache("stats");
    expect(readCache("stats")).toBeNull();
    expect(readCache("books")).toEqual([1]);
    setCacheUser("u2");
    writeCache("books", [3]);
    clearAllCache();
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem("bookie_session_token")).toBe("t");
  });
});
