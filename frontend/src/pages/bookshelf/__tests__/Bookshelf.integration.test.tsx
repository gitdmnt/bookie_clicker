/**
 * Bookshelf ページの結合テスト
 *
 * API モックを使い、書籍の表示・検索・追加フローをテストする。
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
import { BookCard } from "@/pages/bookshelf/BookshelfGrid/BookCard";
import { BookshelfGrid } from "@/pages/bookshelf/BookshelfGrid";
import { readCache, setCacheUser, writeCache } from "@/utils/cache";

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

  it("折り畳みカードは選択し、選択中のカードは読書履歴を開く", async () => {
    const Selection = () => {
      const [selected, setSelected] = React.useState<Book | null>(book1);
      return <Bookshelf book={selected} setBook={setSelected} setPage={setPage} />;
    };
    const { container } = render(<Selection />);
    await screen.findByAltText(book2.title);
    expect(screen.getAllByRole("button", { name: "読む" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `${book2.title}を選択` }));
    expect(setPage).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "読む" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `${book2.title}の記録` }));
    expect(setPage).toHaveBeenCalledWith(2);
    setPage.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "読む" }));
    expect(setPage).toHaveBeenCalledTimes(1);
    expect(setPage).toHaveBeenCalledWith(0);
    expect(container.querySelector("button button")).toBeNull();
  });

  it("選んだ本の行は元のまま残し、その行のすぐ上に広げたカードを差し込む", () => {
    const books = Array.from({ length: 9 }, (_, i) => createBook(100 + i, { title: `本${i + 1}` }));
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const parent = this.parentElement;
      const index = parent?.getAttribute("aria-hidden") === "true"
        ? Array.from(parent.children).indexOf(this) : 0;
      return { top: Math.floor(index / 3) * 100, width: 300 } as DOMRect;
    });
    try {
      const props = { books, onSelect: vi.fn(), setPage };
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
      const titles = () => Array.from(container.querySelectorAll("img")).map((img) => img.alt);
      expect(titles()).toEqual(["本1", "本2", "本3", "本5", "本4", "本5", "本6", "本7", "本8", "本9"]);
      rerender(<BookshelfGrid {...props} selectedBook={books[7]} />);
      expect(titles()).toEqual(["本1", "本2", "本3", "本4", "本5", "本6", "本8", "本7", "本8", "本9"]);
      rerender(<BookshelfGrid {...props} selectedBook={null} />);
      expect(titles()).toEqual(books.map((book) => book.title));
    } finally {
      rect.mockRestore();
    }
  });

  it("行に残った選択中の本をもう一度押しても広げたカードはそのまま。行のほかの本はそちらに切り替える", () => {
    const books = Array.from({ length: 3 }, (_, i) => createBook(300 + i, { title: `本${i + 1}` }));
    const onSelect = vi.fn();
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 0, width: 300 } as DOMRect);
    try {
      const { container } = render(<BookshelfGrid books={books} onSelect={onSelect} setPage={setPage} selectedBook={books[1]} />);
      const expanded = () => container.querySelector("[data-book-expanded]");
      expect(expanded()).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "本2を選択" }));
      expect(expanded()).not.toBeNull();
      expect(onSelect).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "本3を選択" }));
      expect(onSelect).toHaveBeenCalledWith(books[2]);
      fireEvent.click(screen.getByRole("button", { name: "本2の記録" }));
      expect(setPage).toHaveBeenCalledWith(2);
    } finally {
      rect.mockRestore();
    }
  });

  it("折り畳みカードは基準の重なり順の当たり判定で受け、表紙の層はマウスを受けずにその状態で前に出る", () => {
    const onSelect = vi.fn();
    const { container } = render(<BookCard book={book1} isActive={false} onSelect={onSelect} />);
    const hit = screen.getByRole("button", { name: `${book1.title}を選択` });
    const cover = hit.nextElementSibling as HTMLElement;
    expect(cover.hasAttribute("data-book-card")).toBe(true);
    expect(hit.className).toContain("peer");
    expect(cover.className).toContain("pointer-events-none");
    expect(cover.className).toContain("peer-hover:!z-20");
    expect(cover.className).toContain("peer-focus-visible:!z-20");
    expect(cover.className).not.toMatch(/(^|\s)hover:!z-20/);
    expect(Number(hit.style.zIndex)).toBeGreaterThan(20);
    expect(cover.querySelector("button")).toBeNull();
    fireEvent.click(hit);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(container.querySelector("button button")).toBeNull();
  });

  describe("選択の切り替えの動き", () => {
    const books = Array.from({ length: 6 }, (_, i) => createBook(200 + i, { title: `本${i + 1}` }));
    const props = { books, onSelect: vi.fn(), setPage };
    let reduced = false;
    const animate = vi.fn(() => ({}));
    const getAnimations = Object.getOwnPropertyDescriptor(Element.prototype, "getAnimations");

    beforeEach(() => {
      reduced = false;
      animate.mockClear();
      Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true, writable: true });
      Object.defineProperty(Element.prototype, "getAnimations", { value: () => [], configurable: true, writable: true });
      vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
      // 測定用の行は 3 冊ずつ折り返す。表示側の表紙は、広げたカードも含めた並び順に 5px ずつ右、10px ずつ下へ並ぶものとする
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const parent = this.parentElement;
        if (parent?.getAttribute("aria-hidden") === "true") {
          return { top: Math.floor(Array.from(parent.children).indexOf(this) / 3) * 100, width: 300 } as DOMRect;
        }
        const covers = Array.from(
          document.querySelectorAll("[data-book-card], [data-book-expanded]"),
          (card) => card.firstElementChild,
        );
        return { left: covers.indexOf(this) * 5, top: covers.indexOf(this) * 10, width: 300 } as DOMRect;
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      Object.defineProperty(Element.prototype, "animate", { value: undefined, configurable: true, writable: true });
      if (getAnimations) Object.defineProperty(Element.prototype, "getAnimations", getAnimations);
      else delete (Element.prototype as Partial<Element>).getAnimations;
    });

    const transforms = () => new Map(animate.mock.contexts.map((element, i) => [
      element as Element,
      (animate.mock.calls[i] as unknown as [Keyframe[]])[0],
    ]));

    it("広げたカードは押した本の表紙の高さから真上へ出て、切り替えると前のカードの写しが真下へ戻って消える。行の本はずれた分だけ戻す", () => {
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      let frames = transforms();
      const expanded = container.querySelector("[data-book-expanded]")!;
      // 本5 の表紙は 40px にあり、広げたカードは 30px に出る。横には動かさない
      expect(frames.get(expanded)).toEqual([{ transform: "translate(0px, 10px)", opacity: 0 }, { transform: "none", opacity: 1 }]);
      // 差し込みで 1 段下がった本4 は、表紙の層と当たり判定が同じだけ戻る。上の行の本1 は動かない
      const book4 = container.querySelector('[data-book-card="203"]')!;
      expect(frames.get(book4)).toEqual([{ transform: "translate(-5px, -10px)" }, { transform: "none" }]);
      expect(frames.get(book4.previousElementSibling!)).toEqual(frames.get(book4));
      expect(frames.has(container.querySelector('[data-book-card="200"]')!)).toBe(false);

      animate.mockClear();
      rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
      frames = transforms();
      const leaving = container.querySelector("[data-book-leaving]")!;
      expect(leaving.getAttribute("aria-hidden")).toBe("true");
      expect(frames.get(leaving)?.at(-1)).toMatchObject({ transform: expect.stringMatching(/^translate\(0px, /), opacity: 0 });
      expect(frames.get(container.querySelector("[data-book-expanded]")!)?.[0]).toMatchObject({ transform: expect.stringMatching(/^translate\(0px, /) });
      expect(Array.from(frames.values()).every((keyframes) =>
        keyframes.every((frame) => Object.keys(frame).every((key) => key === "transform" || key === "opacity")),
      )).toBe(true);
    });

    it("prefers-reduced-motion のときは動かさない", () => {
      reduced = true;
      const { rerender } = render(<BookshelfGrid {...props} selectedBook={books[1]} />);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      expect(animate).not.toHaveBeenCalled();
    });

    describe("押した本の行を画面上の同じ位置に留める", () => {
      let scrollBy: ReturnType<typeof vi.fn>;
      beforeEach(() => {
        scrollBy = vi.fn();
        vi.stubGlobal("scrollBy", scrollBy);
        // 一番下までスクロールしてあり、下に余りがない
        Object.defineProperty(document.documentElement, "scrollHeight", { value: window.innerHeight + window.scrollY, configurable: true });
      });
      afterEach(() => {
        Reflect.deleteProperty(document.documentElement, "scrollHeight");
      });

      // 表紙は並び順に 10px ずつ下へ並ぶので、上に広げたカードが入った行の本は 10px 下がる
      it("押した本がカードの差し込みでずれた分だけ瞬時にスクロールし、下に余りがなければ書架の下に足す", () => {
        const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
        fireEvent.click(screen.getByRole("button", { name: "本5を選択" }));
        rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
        expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 10);
        expect((container.firstElementChild as HTMLElement).style.paddingBottom).toBe("10px");
      });

      it("別の本へ切り替えても押した本の位置に合わせ、動かない行は補正しない", () => {
        const { rerender } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
        fireEvent.click(screen.getByRole("button", { name: "本2を選択" }));
        rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
        // 本2 は 10px から、上に差し込まれたカードの分 20px へ下がる
        expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 10);
        scrollBy.mockClear();
        fireEvent.click(screen.getByRole("button", { name: "本3を選択" }));
        rerender(<BookshelfGrid {...props} selectedBook={books[2]} />);
        expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 0);
      });

      it("格納では前に選んでいた本の行に合わせる", () => {
        const { rerender } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
        rerender(<BookshelfGrid {...props} selectedBook={null} />);
        expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, -10);
      });

      it("押さずに選ばれたときはスクロールしない", () => {
        const { rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
        rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
        expect(scrollBy).not.toHaveBeenCalled();
      });

      it("prefers-reduced-motion でも補正する", () => {
        reduced = true;
        const { rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
        fireEvent.click(screen.getByRole("button", { name: "本5を選択" }));
        rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
        expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 10);
        expect(animate).not.toHaveBeenCalled();
      });
    });
  });

  it("追加モードの選択中カードに追加ボタンを表示する", () => {
    const onSelect = vi.fn();
    const { container } = render(<BookCard book={book1} isActive onSelect={onSelect} isAddMode />);
    const addButton = screen.getByRole("button", { name: "この本を追加" });
    expect(addButton.className).toContain("bg-nb-yellow");
    fireEvent.click(addButton);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(container.querySelector("button button")).toBeNull();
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

  it("検索結果のカードから本を追加して選択する", async () => {
    const result = createBook(9784001234569, { title: "検索対象の本" });
    mockSearchBooksByISBN.mockResolvedValueOnce([result]);
    mockAddBook.mockResolvedValueOnce(result);
    mockSelectBooks
      .mockResolvedValueOnce([book1, book2])
      .mockResolvedValueOnce([book1, book2, result]);
    const Selection = () => {
      const [selected, setSelected] = React.useState<Book | null>(null);
      return (
        <Bookshelf book={selected} setBook={setSelected} setPage={setPage} />
      );
    };
    render(<Selection />);
    await screen.findAllByAltText(book1.title);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: result.title },
    });
    fireEvent.click(await screen.findByRole("button", { name: `${result.title}を追加` }));
    await waitFor(() => expect(mockAddBook).toHaveBeenCalledWith(result));
    await screen.findByText(result.title);
    expect(screen.getByRole("button", { name: "読む" })).toBeTruthy();
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  });

  it("追加成功後は本棚の再取得を待たずに選択する", async () => {
    const result = createBook(9784001234569, { title: "検索対象の本" });
    mockSearchBooksByISBN.mockResolvedValueOnce([result]);
    mockAddBook.mockResolvedValueOnce(result);
    let finishReload!: (books: Book[]) => void;
    mockSelectBooks.mockResolvedValueOnce([book1, book2]).mockReturnValueOnce(
      new Promise<Book[]>((resolve) => { finishReload = resolve; }),
    );
    const Selection = () => {
      const [selected, setSelected] = React.useState<Book | null>(null);
      return <Bookshelf book={selected} setBook={setSelected} setPage={setPage} />;
    };
    render(<Selection />);
    await screen.findAllByAltText(book1.title);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: result.title } });
    fireEvent.click(await screen.findByRole("button", { name: `${result.title}を追加` }));
    await waitFor(() => expect(mockSelectBooks).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "読む" })).toBeTruthy());
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
    finishReload([book1, book2, result]);
  });

  it("検索結果の追加に失敗するとエラーを表示し再試行できる", async () => {
    const result = createBook(9784001234569, { title: "検索対象の本" });
    mockSearchBooksByISBN.mockResolvedValueOnce([result]);
    mockAddBook.mockRejectedValueOnce(new Error("failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
      await screen.findAllByAltText(book1.title);
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: result.title },
      });
      fireEvent.click(await screen.findByRole("button", { name: `${result.title}を追加` }));
      expect((await screen.findByRole("alert")).textContent).toBe(
        "本の追加中にエラーが発生しました",
      );
      expect(screen.getByAltText(result.title)).toBeTruthy();
      mockAddBook.mockResolvedValueOnce(result);
      mockSelectBooks.mockResolvedValueOnce([book1, book2, result]);
      fireEvent.click(screen.getByRole("button", { name: `${result.title}を追加` }));
      await waitFor(() => expect(mockAddBook).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    } finally {
      log.mockRestore();
    }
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

  it("バーコードを読み取ると検索語に入り検索される", async () => {
    const stop = vi.fn();
    vi.stubGlobal("BarcodeDetector", class {
      detect = vi.fn().mockResolvedValue([{ rawValue: "9784003101018" }]);
    });
    const stream = new MediaStream();
    stream.getTracks = () => [{ stop } as unknown as MediaStreamTrack];
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    try {
      render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
      fireEvent.click(screen.getByRole("button", { name: "Scan barcode" }));
      await waitFor(() => expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("9784003101018"));
      await waitFor(() => expect(mockSearchBooksByISBN).toHaveBeenCalledWith("9784003101018"));
      expect(screen.getByText("この本がない場合は手入力で登録")).toBeTruthy();
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("検索語がないときは手入力の導線を出さない", async () => {
    render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
    await screen.findByAltText("テストブック1");
    expect(screen.queryByText(/手入力/)).toBeNull();
  });

  describe("キャッシュ", () => {
    beforeEach(() => {
      localStorage.clear();
      setCacheUser("u1");
    });

    it("保存済みの一覧を先に出し、サーバー結果で置き換え、保存し直す", async () => {
      writeCache("books", [book1]);
      let resolve!: (v: Book[]) => void;
      mockSelectBooks.mockReturnValue(new Promise<Book[]>((r) => (resolve = r)));
      render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);

      expect(screen.getByAltText("テストブック1")).toBeTruthy();
      expect(screen.queryByAltText("React入門")).toBeNull();

      resolve([book2]);
      await waitFor(() => expect(screen.getByAltText("React入門")).toBeTruthy());
      expect(screen.queryByAltText("テストブック1")).toBeNull();
      expect(readCache<Book[]>("books")!.map((b) => b.isbn)).toEqual([
        book2.isbn,
      ]);
    });

    it("選択中の本が一覧から消えていたら解除する", async () => {
      render(<Bookshelf book={book1} setBook={setBook} setPage={setPage} />);
      await waitFor(() => expect(screen.getByAltText("React入門")).toBeTruthy());
      expect(setBook).not.toHaveBeenCalled();

      mockSelectBooks.mockResolvedValue([book2]);
      setBook.mockClear();
      render(<Bookshelf book={book1} setBook={setBook} setPage={setPage} />);
      await waitFor(() => expect(setBook).toHaveBeenCalledWith(null));
    });

    it("保存済みの一覧だけでは選択を解除しない", async () => {
      writeCache("books", [book2]);
      mockSelectBooks.mockReturnValue(new Promise(() => {}));
      render(<Bookshelf book={book1} setBook={setBook} setPage={setPage} />);
      await Promise.resolve();
      expect(setBook).not.toHaveBeenCalled();
    });
  });
});
