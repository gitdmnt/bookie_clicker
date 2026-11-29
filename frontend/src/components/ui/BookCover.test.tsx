import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BookCover } from "./BookCover";

describe("BookCover", () => {
  it("読み込み失敗でタイトルの頭文字を出す", () => {
    render(
      <BookCover
        src="https://example.com/x.jpg"
        title="哲学入門"
        className="w-4"
      />,
    );
    fireEvent.error(screen.getByAltText("哲学入門"));
    expect(screen.queryByRole("img", { name: "哲学入門" })?.textContent).toBe(
      "哲",
    );
  });

  it("URL が空なら最初から頭文字", () => {
    render(<BookCover src="" title="絶望" className="w-4" />);
    expect(screen.getByRole("img", { name: "絶望" }).textContent).toBe("絶");
  });

  it("一覧の表紙は遅延読み込みと非同期デコードを指定できる", () => {
    render(<BookCover src="/cover.jpg" title="本" className="w-4" loading="lazy" />);
    const image = screen.getByRole("img", { name: "本" });
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("decoding")).toBe("async");
  });
});
