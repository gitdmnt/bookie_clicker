/**
 * Bookshelf ページの結合テスト
 *
 * API モックを使い、書籍の表示・検索・追加フローをテストする。
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor, screen, fireEvent } from "@testing-library/react";
import { createBook } from "@/__tests__/helpers";

// vi.mock ファクトリ内でトップレベル変数を参照できないため、
// vi.hoisted を使ってモック関数を先に定義する。
const { mockSelectBooks, mockSearchBooksByISBN, mockAddBook } = vi.hoisted(
  () => ({
    mockSelectBooks: vi.fn().mockResolvedValue([]),
    mockSearchBooksByISBN: vi.fn().mockResolvedValue([]),
    mockAddBook: vi.fn().mockResolvedValue(undefined),
  }),
);

vi.mock("@/utils/api", () => ({
  selectBooks: mockSelectBooks,
  searchBooksByISBN: mockSearchBooksByISBN,
  addBook: mockAddBook,
}));

vi.mock("@/utils/isbn", () => ({
  parseIsbn: vi.fn((input: string) => {
    const digits = input.replace(/\D/g, "");
    return digits.length === 13 ? Number(digits) : null;
  }),
}));

// vi.mock の後にインポート
import { Bookshelf } from "@/pages/bookshelf";

describe("Bookshelf 結合テスト", () => {
  const book1 = createBook(9784001234567, {
    title: "テストブック1",
    authors: ["著者A"],
    publisher: "テスト出版",
  });
  const book2 = createBook(9784001234568, {
    title: "React入門",
    authors: ["著者B"],
    publisher: "技術書院",
  });

  const setBook = vi.fn<(v: React.SetStateAction<Book | null>) => void>();
  const setPage = vi.fn<(v: React.SetStateAction<number>) => void>();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectBooks.mockResolvedValue([book1, book2]);
  });

  it("書籍一覧が読み込まれて表示される", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);

    await waitFor(() => {
      expect(mockSelectBooks).toHaveBeenCalledWith({
        elementType: "book",
      });
    });
  });

  it("初回レンダリング後に setBook が呼ばれる", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);

    await waitFor(() => {
      expect(setBook).toHaveBeenCalled();
    });
  });

  const registerManually = async (term: string) => {
    const manualId = 1_234_567_890_123_456;
    mockAddBook.mockResolvedValue(
      createBook(manualId, { title: term, authors: ["サークル"] }),
    );
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);

    fireEvent.change(await screen.findByRole("searchbox"), {
      target: { value: term },
    });
    fireEvent.click(await screen.findByText("この本がない場合は手入力で登録"));
    expect((screen.getByLabelText(/タイトル/) as HTMLInputElement).value).toBe(
      term,
    );
    fireEvent.change(screen.getByLabelText(/著者/), {
      target: { value: "サークル" },
    });
    fireEvent.click(screen.getByRole("button", { name: "登録" }));

    await waitFor(() => {
      expect(mockAddBook).toHaveBeenCalledWith(
        expect.objectContaining({ isbn: 0, title: term, authors: ["サークル"] }),
      );
    });
    await waitFor(() => {
      expect(setBook).toHaveBeenCalledWith(
        expect.objectContaining({ isbn: manualId }),
      );
    });
  };

  it("検索結果が 0 件のとき、検索語を引き継いで手入力登録できる", async () => {
    await registerManually("同人誌");
  });

  it("検索結果があるときも末尾から手入力登録に入れる", async () => {
    await registerManually("React");
  });

  it("検索語が ISBN 形式ならタイトルに入れない", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
    fireEvent.change(await screen.findByRole("searchbox"), {
      target: { value: "9780000000000" },
    });
    fireEvent.click(await screen.findByText("この本がない場合は手入力で登録"));
    expect((screen.getByLabelText(/タイトル/) as HTMLInputElement).value).toBe("");
  });

  it("ISDN 入力は検索に回る", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
    fireEvent.change(await screen.findByRole("searchbox"), {
      target: { value: "ISDN278-4-702901-97-8" },
    });
    await waitFor(() =>
      expect(mockSearchBooksByISBN).toHaveBeenCalledWith(
        "ISDN278-4-702901-97-8",
      ),
    );
  });

  it("検索語がないときは手入力の導線を出さない", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
    await screen.findByAltText("テストブック1");
    expect(screen.queryByText(/手入力/)).toBeNull();
  });
});
