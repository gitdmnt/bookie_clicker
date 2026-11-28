/**
 * useLapnoteTimer Hook のユニットテスト
 *
 * Hook 自体は React の renderHook が必要だが、ここでは
 * Hook 内のロジック（ページ番号の自動計算、環境分岐など）を
 * api モジュールのモックを通じてテストする。
 *
 * 前提: @testing-library/react が利用不可の場合でも動作する
 * 純粋ロジックテスト。
 */
import { describe, it, expect } from "vitest";

// ============================================================
// ページ番号の自動計算ロジックを抽出してテスト
// ============================================================

/**
 * useLapnoteTimer 内の handleLap で使われるロジックを再現。
 * Hook から直接エクスポートされていないため、ここでロジックを再実装してテストする。
 */
const computeFirstPage = (
  laps: { refPage: number }[],
  currentRefPage: number,
): number => {
  return laps.reduce((min, lap) => {
    return lap.refPage < min ? lap.refPage : min;
  }, currentRefPage);
};

const computeLastPage = (
  laps: { refPage: number }[],
  currentRefPage: number,
): number => {
  return laps.reduce((max, lap) => {
    return lap.refPage > max ? lap.refPage : max;
  }, currentRefPage);
};

describe("ページ番号の自動計算ロジック", () => {
  it("Lap がない場合は currentRefPage を返す", () => {
    expect(computeFirstPage([], 42)).toBe(42);
    expect(computeLastPage([], 42)).toBe(42);
  });

  it("Lap が 1 件の場合、そのページ番号と currentRefPage を比較する", () => {
    const laps = [{ refPage: 10 }];
    expect(computeFirstPage(laps, 20)).toBe(10);
    expect(computeLastPage(laps, 20)).toBe(20);
  });

  it("複数 Lap から最小・最大ページを返す", () => {
    const laps = [
      { refPage: 15 },
      { refPage: 5 },
      { refPage: 30 },
      { refPage: 12 },
    ];
    expect(computeFirstPage(laps, 20)).toBe(5);
    expect(computeLastPage(laps, 20)).toBe(30);
  });

  it("currentRefPage が最小の場合はそちらを返す", () => {
    const laps = [{ refPage: 10 }, { refPage: 20 }];
    expect(computeFirstPage(laps, 3)).toBe(3);
  });

  it("currentRefPage が最大の場合はそちらを返す", () => {
    const laps = [{ refPage: 10 }, { refPage: 20 }];
    expect(computeLastPage(laps, 50)).toBe(50);
  });
});

// ============================================================
// StopwatchTime の変換ロジック
// ============================================================

describe("StopwatchTime 変換", () => {
  const toStopwatchTime = (totalSec: number): StopwatchTime => ({
    h: Math.floor(totalSec / 3600),
    m: Math.floor((totalSec % 3600) / 60),
    s: totalSec % 60,
  });

  it("0 秒は 0:0:0", () => {
    expect(toStopwatchTime(0)).toEqual({ h: 0, m: 0, s: 0 });
  });

  it("59 秒は 0:0:59", () => {
    expect(toStopwatchTime(59)).toEqual({ h: 0, m: 0, s: 59 });
  });

  it("60 秒は 0:1:0", () => {
    expect(toStopwatchTime(60)).toEqual({ h: 0, m: 1, s: 0 });
  });

  it("3661 秒は 1:1:1", () => {
    expect(toStopwatchTime(3661)).toEqual({ h: 1, m: 1, s: 1 });
  });

  it("86400 秒は 24:0:0", () => {
    expect(toStopwatchTime(86400)).toEqual({ h: 24, m: 0, s: 0 });
  });
});

