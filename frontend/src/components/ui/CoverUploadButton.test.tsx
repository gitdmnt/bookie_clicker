import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

import { CoverUploadButton } from "./CoverUploadButton";
import { BookCover } from "./BookCover";

const file = (type: string, size = 10) =>
  new File([new Uint8Array(size)], "c", { type });

const pick = (f: File) =>
  fireEvent.change(screen.getByLabelText("表紙画像のファイル"), {
    target: { files: [f] },
  });

describe("CoverUploadButton", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    localStorage.setItem("bookie_session_token", "sess-1");
  });

  it("画像を PUT して、返ってきた URL を渡す", async () => {
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ imageUrl: "/covers/1-a.png" }), {
        status: 200,
      }),
    );
    const onUploaded = vi.fn();
    render(
      <CoverUploadButton isbn={42} onUploaded={onUploaded} className="" />,
    );
    pick(file("image/png"));
    await waitFor(() =>
      expect(onUploaded).toHaveBeenCalledWith("/covers/1-a.png"),
    );
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/api\/books\/42\/cover$/);
    expect(init.method).toBe("PUT");
    expect(new Headers(init.headers).get("Content-Type")).toBe("image/png");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer sess-1",
    );
  });

  it("形式とサイズが不正なら送らずに理由を出す", async () => {
    const onUploaded = vi.fn();
    render(<CoverUploadButton isbn={1} onUploaded={onUploaded} className="" />);
    pick(file("image/gif"));
    expect((await screen.findByRole("alert")).textContent).toContain("JPEG");
    pick(file("image/png", 2 * 1024 * 1024 + 1));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("2MB"),
    );
    expect(mockFetch).not.toHaveBeenCalled();
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it("サーバーのエラーメッセージを出す", async () => {
    mockFetch.mockResolvedValue(
      new Response(
        JSON.stringify({ error: { message: "This book already has a cover" } }),
        { status: 409 },
      ),
    );
    render(<CoverUploadButton isbn={1} onUploaded={vi.fn()} className="" />);
    pick(file("image/webp"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "This book already has a cover",
    );
  });

  it("登録後の URL で BookCover が画像を出す", () => {
    render(<BookCover src="/covers/1-a.png" title="本" className="w-4" />);
    expect(screen.getByAltText("本").getAttribute("src")).toBe(
      "/covers/1-a.png",
    );
  });
});
