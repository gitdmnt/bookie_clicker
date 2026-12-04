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

  it("広げたカードは書架の上端に置き、本の並びは選択で変えない。切り替えはカードの中身だけ差し替える", () => {
    const books = Array.from({ length: 9 }, (_, i) => createBook(100 + i, { title: `本${i + 1}` }));
    const props = { books, onSelect: vi.fn(), setPage };
    const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
    const titles = () => Array.from(container.querySelectorAll("img")).map((img) => img.alt);
    const expanded = container.querySelector("[data-book-expanded]")!;
    expect(expanded.closest("[data-book-sticky]")?.className).toContain("sticky");
    expect(titles()).toEqual(["本5", ...books.map((book) => book.title)]);
    rerender(<BookshelfGrid {...props} selectedBook={books[7]} />);
    expect(container.querySelector("[data-book-expanded]")).toBe(expanded);
    expect(titles()).toEqual(["本8", ...books.map((book) => book.title)]);
    rerender(<BookshelfGrid {...props} selectedBook={null} />);
    expect(titles()).toEqual(books.map((book) => book.title));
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

  describe("広げたカードの出入りと隠す動き", () => {
    const books = Array.from({ length: 6 }, (_, i) => createBook(200 + i, { title: `本${i + 1}` }));
    const props = { books, onSelect: vi.fn(), setPage };
    let reduced = false;
    let scrollY = 0;
    const animate = vi.fn(() => ({}));
    const sticky = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-book-sticky]")!;
    const scrollTo = (y: number) => {
      scrollY = y;
      fireEvent.scroll(window);
    };
    const marker = (container: HTMLElement) => container.querySelector("[data-book-expanded] > span[aria-hidden]");
    const pullOut = (container: HTMLElement) => fireEvent.click(sticky(container).querySelector("[data-book-expanded]")!);

    beforeEach(() => {
      reduced = false;
      scrollY = 0;
      animate.mockClear();
      Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true, writable: true });
      Object.defineProperty(window, "scrollY", { get: () => scrollY, configurable: true });
      vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
      // 書架は画面の 100px から始まり、広げたカードは style.top の位置で貼り付く。カードの下端は上端から 200px、下の余白と枠は 19px
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const card = this.closest<HTMLElement>("[data-book-sticky]");
        const top = card ? Math.max(100 - scrollY, parseFloat(card.style.top) || 0) : 0;
        if (this === card) return { top, bottom: top + 208, width: 300 } as DOMRect;
        if (card && this.hasAttribute("data-book-expanded")) return { top: top + 8, bottom: top + 200, width: 300 } as DOMRect;
        if (this.firstElementChild?.hasAttribute("data-book-sticky")) return { top: 100 - scrollY } as DOMRect;
        return { top: 0, width: 300 } as DOMRect;
      });
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, "getComputedStyle").mockImplementation((element) => element.hasAttribute("data-book-expanded")
        ? { paddingBottom: "16px", borderBottomWidth: "3px" } as CSSStyleDeclaration
        : computed(element));
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      Object.defineProperty(Element.prototype, "animate", { value: undefined, configurable: true, writable: true });
      Reflect.deleteProperty(window, "scrollY");
    });

    const keyframes = () => new Map(animate.mock.contexts.map((element, i) => [
      element as Element,
      (animate.mock.calls[i] as unknown as [Keyframe[]])[0],
    ]));

    it("初めて選ぶと上端のその場に現れ、切り替えでは動かさず、外すと写しをその場で消す", () => {
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      expect(keyframes().get(sticky(container))).toEqual([
        { opacity: 0, transform: "translateY(-0.5rem)" },
        { opacity: 1, transform: "none" },
      ]);
      animate.mockClear();
      rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
      expect(animate).not.toHaveBeenCalled();
      rerender(<BookshelfGrid {...props} selectedBook={null} />);
      const leaving = container.querySelector<HTMLElement>("[data-book-leaving]")!;
      expect(leaving.getAttribute("aria-hidden")).toBe("true");
      expect(leaving.style.position).toBe("absolute");
      expect(keyframes().get(leaving)?.at(-1)).toEqual({ opacity: 0, transform: "translateY(-0.5rem)" });
    });

    it("prefers-reduced-motion のときは動かさない", () => {
      reduced = true;
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      scrollTo(500);
      pullOut(container);
      rerender(<BookshelfGrid {...props} selectedBook={null} />);
      expect(animate).not.toHaveBeenCalled();
      expect(container.querySelector("[data-book-leaving]")).toBeNull();
    });

    it("下へスクロールすると下の余白と枠だけ残して隠れ、一番上に戻るまで隠れたまま。隠れたカードはどこを押しても引き出し、下へスクロールした分だけ隠し直す", () => {
      const { container } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
      expect(sticky(container).style.top).toBe("-181px");
      expect(marker(container)).toBeNull();
      scrollTo(500);
      expect(marker(container)).not.toBeNull();
      scrollTo(480);
      expect(marker(container)).not.toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "読む" }));
      expect(setPage).not.toHaveBeenCalled();
      expect(sticky(container).style.top).toBe("0px");
      expect(marker(container)).toBeNull();
      expect(window.scrollY).toBe(480);
      scrollTo(470);
      expect(sticky(container).style.top).toBe("0px");
      scrollTo(500);
      expect(sticky(container).style.top).toBe("-30px");
      scrollTo(700);
      expect(sticky(container).style.top).toBe("-181px");
      expect(marker(container)).not.toBeNull();
      scrollTo(650);
      expect(sticky(container).style.top).toBe("-181px");

      fireEvent.click(screen.getByRole("button", { name: "本5の記録" }));
      expect(setPage).not.toHaveBeenCalled();
      expect(sticky(container).style.top).toBe("0px");
      fireEvent.click(screen.getByRole("button", { name: "本5の記録" }));
      expect(setPage).toHaveBeenCalledWith(2);

      scrollTo(0);
      expect(marker(container)).toBeNull();
    });

    it("隠れているときに別の本に切り替えると、スクロール位置はそのままで全部見せ、下へスクロールした分だけ隠し直す", () => {
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={books[4]} />);
      scrollTo(500);
      expect(sticky(container).style.top).toBe("-181px");
      rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
      expect(sticky(container).style.top).toBe("0px");
      expect(marker(container)).toBeNull();
      expect(window.scrollY).toBe(500);
      scrollTo(520);
      expect(sticky(container).style.top).toBe("-20px");
      scrollTo(700);
      expect(sticky(container).style.top).toBe("-181px");
      rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
      expect(sticky(container).style.top).toBe("-181px");
    });

    it("何も選んでいない状態で下へスクロールしてから本を選ぶと、スクロール位置はそのままで全部見せ、下へスクロールした分だけ隠し直す", () => {
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
      scrollTo(500);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      expect(sticky(container).style.top).toBe("0px");
      expect(marker(container)).toBeNull();
      expect(window.scrollY).toBe(500);
      scrollTo(520);
      expect(sticky(container).style.top).toBe("-20px");
    });

    it("隠れたカードを引き出すときは、隠れていた位置から transform で滑り降ろす", () => {
      const slide = [{ transform: "translateY(-181px)" }, { transform: "none" }];
      const { container, rerender } = render(<BookshelfGrid {...props} selectedBook={null} />);
      scrollTo(500);
      rerender(<BookshelfGrid {...props} selectedBook={books[4]} />);
      expect(animate.mock.calls.map((call) => (call as unknown as [Keyframe[]])[0])).toEqual([
        slide,
        [{ opacity: 0 }, { opacity: 1 }],
      ]);

      scrollTo(700);
      animate.mockClear();
      pullOut(container);
      expect(keyframes().get(sticky(container))).toEqual(slide);

      scrollTo(900);
      animate.mockClear();
      rerender(<BookshelfGrid {...props} selectedBook={books[1]} />);
      expect(keyframes().get(sticky(container))).toEqual(slide);

      animate.mockClear();
      scrollTo(950);
      expect(sticky(container).style.top).toBe("-50px");
      expect(animate).not.toHaveBeenCalled();
    });

    it("押した本は選ぶだけで、本の並びもスクロール位置も変えない", () => {
      const onSelect = vi.fn();
      const scrollBy = vi.fn();
      vi.stubGlobal("scrollBy", scrollBy);
      const { container } = render(<BookshelfGrid {...props} onSelect={onSelect} selectedBook={books[0]} />);
      const order = () => Array.from(container.querySelectorAll("[data-book-card]"), (card) => card.getAttribute("data-book-card"));
      const before = order();
      fireEvent.click(screen.getByRole("button", { name: "本4を選択" }));
      expect(onSelect).toHaveBeenCalledWith(books[3]);
      expect(order()).toEqual(before);
      expect(scrollBy).not.toHaveBeenCalled();
    });
  });

  it("追加モードの選択中カードに追加ボタンを表示する", () => {
    const onSelect = vi.fn();
    const { container } = render(<BookCard book={book1} isActive onSelect={onSelect} isAddMode />);
    const addButton = screen.getByRole("button", { name: "この本を追加" });
    expect(addButton.className).toContain("key-primary");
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

    it("並べ方のタブで書架の並びを変え、選んだ並べ方を保つ", async () => {
      const noNdc = createBook(9784001234569, { title: "分類なし", publisher: "", ndc: null });
      mockSelectBooks.mockResolvedValue([
        { ...book1, ndc: "913.6" },
        noNdc,
        { ...book2, ndc: "007.6" },
      ]);
      const { container, unmount } = render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
      await screen.findByAltText("テストブック1");
      const order = () => Array.from(container.querySelectorAll("img")).map((img) => img.alt);
      expect(screen.getByRole("tab", { name: "追加順" }).getAttribute("aria-selected")).toBe("true");
      expect(order()).toEqual(["テストブック1", "分類なし", "React入門"]);

      fireEvent.click(screen.getByRole("tab", { name: "NDC" }));
      expect(order()).toEqual(["React入門", "テストブック1", "分類なし"]);
      fireEvent.click(screen.getByRole("tab", { name: "出版社" }));
      // テスト出版（仮名）、技術書院（漢字）の順。出版社が空の本は末尾
      expect(order()).toEqual(["テストブック1", "React入門", "分類なし"]);

      unmount();
      render(<Bookshelf book={null} setBook={setBook} setPage={setPage} />);
      expect(screen.getByRole("tab", { name: "出版社" }).getAttribute("aria-selected")).toBe("true");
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
