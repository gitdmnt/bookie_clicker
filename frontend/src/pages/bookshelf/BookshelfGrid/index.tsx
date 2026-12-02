import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { BookCard } from "./BookCard";

export const BookshelfGrid = ({
  books,
  selectedBook,
  onSelect,
  setPage,
  isAddMode = false,
  onCoverUploaded,
}: {
  books: Book[];
  selectedBook: Book | null;
  onSelect: (book: Book) => void;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  isAddMode?: boolean;
  onCoverUploaded?: (book: Book, imageUrl: string) => void;
}) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<number[][]>([]);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    const measure = measureRef.current;
    if (!grid || !measure) return;
    const updateRows = () => {
      measure.style.width = `${grid.getBoundingClientRect().width}px`;
      const next: number[][] = [];
      let previousTop: number | undefined;
      Array.from(measure.children).forEach((child, index) => {
        const top = child.getBoundingClientRect().top;
        if (top !== previousTop) next.push([]);
        next[next.length - 1].push(index);
        previousTop = top;
      });
      setRows((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    updateRows();
    const observer = new ResizeObserver(updateRows);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [books]);

  // 選択中の行の本をもう一度押すと、広げたカードを閉じる。選択が変わったら開いた状態に戻す。
  const selectedIsbn = selectedBook?.isbn;
  const [isClosed, setIsClosed] = useState(false);
  const [closedFor, setClosedFor] = useState(selectedIsbn);
  if (closedFor !== selectedIsbn) {
    setClosedFor(selectedIsbn);
    setIsClosed(false);
  }
  const expandedIsbn = isClosed || closedFor !== selectedIsbn ? undefined : selectedIsbn;

  // 広げたカードが替わる描画の直前に、行の本の表紙の位置と、いま広げているカードの写しを取る。
  // 動いている途中でも、見えている位置から次の動きへ続ける。
  const committedIsbnRef = useRef(expandedIsbn);
  const beforeRef = useRef<{
    covers: Map<string, DOMRect>;
    leaving: { node: HTMLElement; rect: DOMRect; cover: DOMRect; opacity: string } | null;
  } | null>(null);
  if (expandedIsbn !== committedIsbnRef.current && gridRef.current) {
    const grid = gridRef.current;
    const current = grid.querySelector<HTMLElement>("[data-book-expanded]");
    beforeRef.current = {
      covers: new Map(
        Array.from(grid.querySelectorAll<HTMLElement>("[data-book-card]"), (card) => [
          card.dataset.bookCard!,
          card.firstElementChild!.getBoundingClientRect(),
        ]),
      ),
      leaving: current && {
        node: current.cloneNode(true) as HTMLElement,
        rect: current.getBoundingClientRect(),
        cover: current.firstElementChild!.getBoundingClientRect(),
        opacity: getComputedStyle(current).opacity,
      },
    };
  }

  // 広げたカードは押した本の表紙の位置から上の行へ出し、閉じたカードは写しを行の本の表紙へ戻して消す。
  // 行の本は並びを変えず、カードの差し込みで上下にずれる分だけ元の位置から戻す（FLIP）。
  useLayoutEffect(() => {
    const before = beforeRef.current;
    const previous = committedIsbnRef.current;
    beforeRef.current = null;
    committedIsbnRef.current = expandedIsbn;
    const grid = gridRef.current;
    if (expandedIsbn === previous || !before || !grid || typeof grid.animate !== "function") return;
    grid.querySelectorAll("[data-book-leaving]").forEach((node) => node.remove());
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    grid
      .querySelectorAll("[data-book-card], [data-book-hit], [data-book-expanded]")
      .forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
    const timing = { duration: 200, easing: "ease-out" };
    const move = (dx: number, dy: number) => `translate(${dx}px, ${dy}px)`;
    const coverOf = (isbn: number) =>
      grid.querySelector(`[data-book-card="${isbn}"]`)?.firstElementChild?.getBoundingClientRect();

    grid.querySelectorAll<HTMLElement>("[data-book-card]").forEach((card) => {
      const from = before.covers.get(card.dataset.bookCard!);
      if (!from) return;
      const to = card.firstElementChild!.getBoundingClientRect();
      if (from.left === to.left && from.top === to.top) return;
      // 当たり判定も表紙と一緒に動かし、動いている途中も見えている本を押せるようにする
      const hit = card.previousElementSibling as HTMLElement | null;
      [card, hit?.hasAttribute("data-book-hit") ? hit : null].forEach((element) =>
        element?.animate([{ transform: move(from.left - to.left, from.top - to.top) }, { transform: "none" }], timing),
      );
    });

    const entering = grid.querySelector<HTMLElement>("[data-book-expanded]");
    const from = expandedIsbn === undefined ? undefined : before.covers.get(String(expandedIsbn));
    if (entering && from) {
      const to = entering.firstElementChild!.getBoundingClientRect();
      entering.animate(
        [{ transform: move(from.left - to.left, from.top - to.top), opacity: 0 }, { transform: "none", opacity: 1 }],
        timing,
      );
    }

    const target = previous === undefined ? undefined : coverOf(previous);
    if (before.leaving && target) {
      const { node, rect, cover, opacity } = before.leaving;
      const origin = grid.getBoundingClientRect();
      node.removeAttribute("data-book-expanded");
      node.setAttribute("data-book-leaving", "");
      node.setAttribute("aria-hidden", "true");
      node.inert = true;
      Object.assign(node.style, {
        position: "absolute",
        left: `${rect.left - origin.left}px`,
        top: `${rect.top - origin.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        boxSizing: "border-box",
        margin: "0",
        pointerEvents: "none",
      });
      grid.append(node);
      const animation = node.animate(
        [{ transform: "none", opacity }, { transform: move(target.left - cover.left, target.top - cover.top), opacity: 0 }],
        timing,
      );
      animation.onfinish = animation.oncancel = () => node.remove();
    }
  }, [expandedIsbn]);

  const activeIndex = books.findIndex((book) => book.isbn === expandedIsbn);
  const renderBook = (book: Book, isActive = false) => (
    <BookCard
      key={isActive ? `expanded-${book.isbn}` : book.isbn}
      book={book}
      isActive={isActive}
      onSelect={() => {
        if (book.isbn !== selectedIsbn) onSelect(book);
        else setIsClosed((closed) => !closed);
      }}
      setPage={isAddMode ? undefined : setPage}
      isAddMode={isAddMode}
      onCoverUploaded={onCoverUploaded && ((url) => onCoverUploaded(book, url))}
    />
  );

  return (
    <>
      <div ref={gridRef} className="relative flex flex-wrap overflow-x-hidden">
        {activeIndex < 0 || rows.length === 0 ? books.map((book) => renderBook(book)) : rows.map((row) => (
          <Fragment key={row[0]}>
            {row.includes(activeIndex) && (
              <>
                {renderBook(books[activeIndex], true)}
                <div className="w-full" />
              </>
            )}
            {row.map((index) => renderBook(books[index]))}
            <div className="w-full" />
          </Fragment>
        ))}
      </div>
      <div ref={measureRef} aria-hidden="true" className="flex flex-wrap invisible fixed top-0 left-0 pointer-events-none">
        {books.map((book) => (
          <div key={book.isbn} className="my-2">
            <div className="box-content border-3" style={{ width: "6rem", marginRight: "-3rem", padding: "0.25rem", height: "9rem" }} />
          </div>
        ))}
      </div>
    </>
  );
};
