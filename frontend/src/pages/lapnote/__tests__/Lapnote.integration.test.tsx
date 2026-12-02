/**
 * Lapnote ページの結合テスト
 *
 * タイマー操作・ラップノート記録の基本フローをテストする。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createBook } from "@/__tests__/helpers";

const {
  mockGetTimer,
  mockGetTimerLaps,
  mockOnTimerTick,
  mockStartTimer,
  mockStopTimer,
  mockTimerLap,
  mockPauseTimer,
  mockResetTimer,
  mockInsertLap,
  mockDeleteLap,
  mockInsertReadingLog,
  mockSelectReadingLogs,
  mockSelectLaps,
  mockSelectBooks,
} = vi.hoisted(() => ({
  mockGetTimer: vi.fn(),
  mockGetTimerLaps: vi.fn(),
  mockOnTimerTick: vi.fn(),
  mockStartTimer: vi.fn(),
  mockStopTimer: vi.fn(),
  mockTimerLap: vi.fn(),
  mockPauseTimer: vi.fn(),
  mockResetTimer: vi.fn(),
  mockInsertLap: vi.fn(),
  mockDeleteLap: vi.fn(),
  mockInsertReadingLog: vi.fn(),
  mockSelectReadingLogs: vi.fn().mockResolvedValue([]),
  mockSelectLaps: vi.fn().mockResolvedValue([]),
  mockSelectBooks: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/utils/api", () => ({
  getTimer: mockGetTimer,
  getTimerLaps: mockGetTimerLaps,
  onTimerTick: mockOnTimerTick,
  startTimer: mockStartTimer,
  stopTimer: mockStopTimer,
  timerLap: mockTimerLap,
  apiErrorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
  pauseTimer: mockPauseTimer,
  resetTimer: mockResetTimer,
  insertLap: mockInsertLap,
  deleteLap: mockDeleteLap,
  insertReadingLog: mockInsertReadingLog,
  selectReadingLogs: mockSelectReadingLogs,
  selectLaps: mockSelectLaps,
  selectBooks: mockSelectBooks,
}));

import { Lapnote } from "@/pages/lapnote";

describe("Lapnote 結合テスト", () => {
  const book = createBook(9784001234567, {
    title: "テスト本",
    pageCount: 300,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTimer.mockResolvedValue({
      elapsed: 0,
      h: 0,
      m: 0,
      s: 0,
      isRunning: false,
    });
    mockGetTimerLaps.mockResolvedValue([]);
    mockOnTimerTick.mockResolvedValue(async () => {});
  });

  it("本が選択されていない場合、選択を促すメッセージを表示する", () => {
    render(<Lapnote book={null} />);
    expect(screen.getByText(/本棚から本を選んで/)).toBeTruthy();
  });

  it("本が選択されている場合、タイマーが表示される", async () => {
    render(<Lapnote book={book} />);

    // onTimerTick が登録されることを確認
    expect(mockOnTimerTick).toHaveBeenCalled();
  });

  it("開始ボタンは API の応答を待たずに停止ボタンへ切り替わる", async () => {
    mockStartTimer.mockReturnValue(new Promise(() => {}));
    render(<Lapnote book={book} />);

    await userEvent.click(screen.getByLabelText("Start timer"));

    expect(screen.getByLabelText("Stop timer")).toBeTruthy();
  });

  it("開始に失敗したら開始ボタンに戻してエラーを出す", async () => {
    let fail!: (e: Error) => void;
    mockStartTimer.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<Lapnote book={book} />);

    await userEvent.click(screen.getByLabelText("Start timer"));
    expect(screen.getByLabelText("Stop timer")).toBeTruthy();
    await act(async () => fail(new Error("network down")));

    expect(screen.getByLabelText("Start timer")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("network down");
  });

  it("開始の応答前に停止を押しても、開始が済んでから止める", async () => {
    let done!: () => void;
    mockStartTimer.mockReturnValue(new Promise<void>((r) => (done = r)));
    mockStopTimer.mockResolvedValue(undefined);
    render(<Lapnote book={book} />);

    await userEvent.click(screen.getByLabelText("Start timer"));
    await userEvent.click(screen.getByLabelText("Stop timer"));
    expect(screen.getByLabelText("Start timer")).toBeTruthy();
    expect(mockStopTimer).not.toHaveBeenCalled();

    await act(async () => done());
    expect(mockStopTimer).toHaveBeenCalledTimes(1);
  });

  it("ページ入力欄を空にしてから別の数字を打ち直せる", async () => {
    mockStartTimer.mockResolvedValue(undefined);
    mockTimerLap.mockResolvedValue({ elapsedMs: 0, note: "", refPage: 42 });
    const user = userEvent.setup();
    render(<Lapnote book={book} />);
    await user.click(screen.getByLabelText("Start timer"));
    await user.click(screen.getByLabelText("Add note"));
    const input = screen.getByRole("spinbutton") as HTMLInputElement;

    await user.clear(input);
    expect(input.value).toBe("");

    // 空のままでは記録しない
    await user.click(screen.getByRole("button", { name: /記録/ }));
    expect(mockTimerLap).not.toHaveBeenCalled();

    await user.type(input, "42");
    expect(input.value).toBe("42");

    await user.click(screen.getByRole("button", { name: /記録/ }));
    expect(mockTimerLap).toHaveBeenCalledWith("", 42);
  });
});
