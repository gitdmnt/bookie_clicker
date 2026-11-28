/**
 * 設定ページ (API トークン管理) の結合テスト
 *
 * 発行時の平文表示、一覧、失効のフローを API モックでテストする。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockList, mockCreate, mockRevoke } = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockCreate: vi.fn(),
  mockRevoke: vi.fn(),
}));

vi.mock("@/utils/api", () => ({
  listApiTokens: mockList,
  createApiToken: mockCreate,
  revokeApiToken: mockRevoke,
  apiErrorMessage: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}));

import { Settings } from "@/pages/settings";

const tokenInfo = {
  id: "t1",
  name: "Claude Code",
  prefix: "bkc_1234",
  scopes: ["read", "write"],
  createdAt: "2026-03-01T00:00:00+00:00",
  expiresAt: null,
  lastUsedAt: null,
};

describe("Settings (API トークン)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue([]);
  });

  it("トークンが無いときは「トークンはありません」を表示する", async () => {
    render(<Settings />);
    expect(await screen.findByText("トークンはありません")).toBeTruthy();
  });

  it("発行すると平文を 1 度だけ表示し、閉じると消える", async () => {
    mockCreate.mockResolvedValue({ ...tokenInfo, token: "bkc_secretvalue" });
    mockList.mockResolvedValueOnce([]).mockResolvedValue([tokenInfo]);
    const user = userEvent.setup();
    render(<Settings />);
    await screen.findByText("トークンはありません");

    await user.type(screen.getByLabelText("名前"), "Claude Code");
    await user.click(screen.getByText("トークンを発行"));

    expect((await screen.findByTestId("issued-token")).textContent).toBe(
      "bkc_secretvalue",
    );
    expect(mockCreate).toHaveBeenCalledWith({
      name: "Claude Code",
      scopes: ["read", "write"],
      expiresInDays: 90,
    });
    // 一覧には接頭辞だけが出て、平文は出ない
    expect(await screen.findByText(/bkc_1234…/)).toBeTruthy();
    expect(screen.getAllByText(/bkc_secretvalue/)).toHaveLength(1);

    await user.click(screen.getByText("閉じる"));
    expect(screen.queryByText("bkc_secretvalue")).toBeNull();
  });

  it("名前が空、または権限が無いと発行ボタンが押せない", async () => {
    const user = userEvent.setup();
    render(<Settings />);
    await screen.findByText("トークンはありません");
    const button = screen.getByText("トークンを発行").closest("button")!;
    expect(button.disabled).toBe(true);
    await user.type(screen.getByLabelText("名前"), "x");
    expect(button.disabled).toBe(false);
    await user.click(screen.getByLabelText(/読み取り/));
    await user.click(screen.getByLabelText(/書き込み/));
    expect(button.disabled).toBe(true);
  });

  it("失効は確認後に API を呼んで一覧を更新する", async () => {
    mockList.mockResolvedValueOnce([tokenInfo]).mockResolvedValue([]);
    mockRevoke.mockResolvedValue(undefined);
    window.confirm = vi.fn().mockReturnValue(true);
    const user = userEvent.setup();
    render(<Settings />);
    await screen.findByText("Claude Code");
    await user.click(screen.getByText("失効"));
    await waitFor(() => expect(mockRevoke).toHaveBeenCalledWith("t1"));
    expect(await screen.findByText("トークンはありません")).toBeTruthy();
  });

  it("確認で取り消すと失効しない", async () => {
    mockList.mockResolvedValue([tokenInfo]);
    window.confirm = vi.fn().mockReturnValue(false);
    const user = userEvent.setup();
    render(<Settings />);
    await screen.findByText("Claude Code");
    await user.click(screen.getByText("失効"));
    expect(mockRevoke).not.toHaveBeenCalled();
  });

  it("API エラーを表示する", async () => {
    mockCreate.mockRejectedValue(new Error("Too many active tokens"));
    const user = userEvent.setup();
    render(<Settings />);
    await screen.findByText("トークンはありません");
    await user.type(screen.getByLabelText("名前"), "x");
    await user.click(screen.getByText("トークンを発行"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Too many active tokens",
    );
  });
});
