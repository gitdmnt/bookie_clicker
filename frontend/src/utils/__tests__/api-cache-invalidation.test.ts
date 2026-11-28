import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/utils/api-web", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/api-web")>()),
  addReadingLog: vi.fn().mockResolvedValue(undefined),
  deleteReadingLogs: vi.fn().mockRejectedValue(new Error("fail")),
}));

import { addReadingLog, deleteReadingLogs } from "@/utils/api";
import { readCache, setCacheUser, writeCache } from "@/utils/cache";

describe("書き込み API とキャッシュ無効化", () => {
  beforeEach(() => {
    localStorage.clear();
    setCacheUser("u1");
    writeCache("stats", { books: [], allLogs: [] });
    writeCache("books", []);
  });

  it("成功したら統計と本棚のキャッシュを消す", async () => {
    await (addReadingLog as (...a: unknown[]) => Promise<unknown>)();
    expect(readCache("stats")).toBeNull();
    expect(readCache("books")).toBeNull();
  });

  it("失敗したときは残す", async () => {
    await expect(
      (deleteReadingLogs as (...a: unknown[]) => Promise<unknown>)(),
    ).rejects.toThrow();
    expect(readCache("stats")).not.toBeNull();
  });
});
