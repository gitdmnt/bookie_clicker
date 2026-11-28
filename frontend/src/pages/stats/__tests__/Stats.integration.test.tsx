import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor, screen } from "@testing-library/react";
import { createBook, createReadingLog } from "@/__tests__/helpers";

const { mockSelectBooks, mockSelectReadingLogs, mockSelectLaps } = vi.hoisted(
  () => ({
    mockSelectBooks: vi.fn(),
    mockSelectReadingLogs: vi.fn(),
    mockSelectLaps: vi.fn().mockResolvedValue([]),
  }),
);

vi.mock("@/utils/api", () => ({
  selectBooks: mockSelectBooks,
  selectReadingLogs: mockSelectReadingLogs,
  selectLaps: mockSelectLaps,
}));

vi.mock("@/pages/stats/CumulativeChart", () => ({ CumulativeChart: () => null }));
vi.mock("@/components/stats/ActivityHeatmap", () => ({ ActivityHeatmap: () => null }));
vi.mock("@/components/statistics/TimeSlotDistribution", () => ({
  TimeSlotDistribution: () => null,
}));
vi.mock("@/pages/stats/TopBooksRanking", () => ({ TopBooksRanking: () => null }));

import { Stats } from "@/pages/stats";
import { readCache, setCacheUser, writeCache } from "@/utils/cache";

const book = createBook(9784001234567);
const logs = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    createReadingLog(book.isbn, { id: `l${i}` }),
  );

describe("Stats キャッシュ", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setCacheUser("u1");
    mockSelectBooks.mockResolvedValue([book]);
  });

  it("保存済みの元データを先に表示し、サーバー結果で置き換える", async () => {
    writeCache("stats", {
      books: [book],
      allLogs: logs(2).map((l) => ({ readingLog: l, laps: [] })),
    });
    let resolve!: (v: ReadingLog[]) => void;
    mockSelectReadingLogs.mockReturnValue(
      new Promise<ReadingLog[]>((r) => (resolve = r)),
    );
    render(<Stats />);

    expect(screen.queryByText("統計を読み込み中...")).toBeNull();
    expect(screen.getByText("全体統計")).toBeTruthy();

    resolve(logs(5));
    await waitFor(() =>
      expect(readCache<{ allLogs: unknown[] }>("stats")!.allLogs).toHaveLength(5),
    );
  });

  it("保存が無いときは読み込み中を出す", async () => {
    mockSelectReadingLogs.mockReturnValue(new Promise(() => {}));
    render(<Stats />);
    expect(screen.getByText("統計を読み込み中...")).toBeTruthy();
  });
});
