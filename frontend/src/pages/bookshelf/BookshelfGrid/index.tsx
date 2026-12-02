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

  // 選択が変わる描画の直前に、各カードの表紙の位置を読む。動いている途中のカードも見えている位置から続ける。
  const selectedIsbn = selectedBook?.isbn;
  const committedIsbnRef = useRef(selectedIsbn);
  const beforeRef = useRef<Map<string, DOMRect> | null>(null);
  if (selectedIsbn !== committedIsbnRef.current && gridRef.current) {
    beforeRef.current = new Map(
      Array.from(gridRef.current.querySelectorAll<HTMLElement>("[data-book-card]"), (card) => [
        card.dataset.bookCard!,
        card.firstElementChild!.getBoundingClientRect(),
      ]),
    );
  }

  // 新しい位置を測り、古い位置からの差を transform で打ち消してから戻す（FLIP）。
  useLayoutEffect(() => {
    const before = beforeRef.current;
    const changed = selectedIsbn !== committedIsbnRef.current;
    committedIsbnRef.current = selectedIsbn;
    beforeRef.current = null;
    const grid = gridRef.current;
    if (!changed || !before || !grid) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const cards = Array.from(grid.querySelectorAll<HTMLElement>("[data-book-card]"));
    if (typeof cards[0]?.animate !== "function") return;
    grid
      .querySelectorAll("[data-book-card], [data-book-hit]")
      .forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
    const timing = { duration: 200, easing: "ease-out" };
    cards.forEach((card) => {
      const from = before.get(card.dataset.bookCard!);
      if (!from) return;
      const to = card.firstElementChild!.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (dx === 0 && dy === 0) return;
      // 当たり判定も表紙と一緒に動かし、動いている途中も見えている本を押せるようにする
      const hit = card.previousElementSibling as HTMLElement | null;
      [card, hit?.hasAttribute("data-book-hit") ? hit : null].forEach((element) =>
        element?.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], timing),
      );
    });
    grid
      .querySelector<HTMLElement>("[data-book-details]")
      ?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  }, [selectedIsbn]);

  const activeIndex = books.findIndex((book) => book.isbn === selectedBook?.isbn);
  const renderBook = (book: Book) => (
    <BookCard
      key={book.isbn}
      book={book}
      isActive={book.isbn === selectedBook?.isbn}
      onSelect={() => onSelect(book)}
      setPage={isAddMode ? undefined : setPage}
      isAddMode={isAddMode}
      onCoverUploaded={onCoverUploaded && ((url) => onCoverUploaded(book, url))}
    />
  );

  return (
    <>
      <div ref={gridRef} className="flex flex-wrap overflow-x-hidden">
        {activeIndex < 0 || rows.length === 0 ? books.map(renderBook) : rows.map((row) => (
          <Fragment key={row[0]}>
            {row.includes(activeIndex) && (
              <>
                {renderBook(books[activeIndex])}
                <div className="w-full" />
              </>
            )}
            {row.filter((index) => index !== activeIndex).map((index) => renderBook(books[index]))}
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
