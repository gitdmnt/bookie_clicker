import { describe, it, expect } from "vitest";
import { createBook } from "@/__tests__/helpers";
import {
  buildManualBook,
  findSameManualBook,
  isManualBook,
} from "@/utils/book";

describe("ISBN なしの本", () => {
  it("内部 ID の範囲だけ手入力の本と判定する", () => {
    expect(isManualBook({ isbn: 9784873119038 })).toBe(false);
    expect(isManualBook({ isbn: 1_234_567_890_123_456 })).toBe(true);
  });

  it("入力から isbn 0 の本を作る (ID はサーバーが振る)", () => {
    const book = buildManualBook({
      title: " 同人誌 ",
      authors: "A、B, C",
      publisher: "",
      year: "2020",
      pageCount: "abc",
    });
    expect(book).toMatchObject({
      isbn: 0,
      title: "同人誌",
      authors: ["A", "B", "C"],
      year: 2020,
      pageCount: 0,
    });
  });

  it("タイトルと著者が同じ手入力の本だけ重複とみなす", () => {
    const manual = createBook(1_234_567_890_123_456, {
      title: "同人誌",
      authors: ["A"],
    });
    const isbnBook = createBook(9784873119038, {
      title: "同人誌",
      authors: ["A"],
    });
    expect(
      findSameManualBook([isbnBook, manual], {
        title: "同人誌",
        authors: ["A"],
      }),
    ).toBe(manual);
    expect(
      findSameManualBook([manual], { title: "同人誌", authors: ["B"] }),
    ).toBeUndefined();
    expect(
      findSameManualBook([isbnBook], { title: "同人誌", authors: ["A"] }),
    ).toBeUndefined();
  });
});
