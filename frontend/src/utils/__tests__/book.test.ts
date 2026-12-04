import { describe, it, expect } from "vitest";
import { createBook } from "@/__tests__/helpers";
import {
  buildManualBook,
  findSameManualBook,
  isManualBook,
  sortBooks,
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

describe("書架の並べ替え", () => {
  const books = [
    createBook(1, { publisher: "青土社", ndc: "913.6" }),
    createBook(2, { publisher: "", ndc: null }),
    createBook(3, { publisher: "河出書房新社", ndc: "007.6079" }),
    createBook(4, { publisher: "青土社", ndc: undefined }),
    createBook(5, { publisher: "講談社", ndc: "913.6" }),
    createBook(6, { publisher: "河出書房新社", ndc: "134.96" }),
  ];
  const order = (sorted: Book[]) => sorted.map((b) => b.isbn);

  it("追加した順は受け取った並びのまま", () => {
    expect(sortBooks(books, "added")).toBe(books);
  });

  it("出版社は読みの順に並べ、空の出版社は末尾。同じ出版社の中は追加した順", () => {
    expect(order(sortBooks(books, "publisher"))).toEqual([3, 6, 5, 1, 4, 2]);
  });

  it("NDC は番号の順に並べ、番号のない本は追加した順のまま末尾", () => {
    expect(order(sortBooks(books, "ndc"))).toEqual([3, 6, 1, 5, 2, 4]);
  });

  it("元の配列を変えない", () => {
    sortBooks(books, "ndc");
    expect(order(books)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
