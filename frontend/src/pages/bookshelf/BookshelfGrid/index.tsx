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

  const selectedIsbn = selectedBook?.isbn;
  const expandedIsbn = selectedIsbn;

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

  // 押した本の行（格納では前に選んでいた本の行）は、差し込みと取り除きでずれた分だけ瞬時にスクロールして画面上の同じ位置に留める。
  // 押す前の位置は動いている途中なら見えている位置なので、行の本の FLIP はその行では動きなしになり、揺れない。
  // 最下部では補正に要る分だけ書架の下に余白を足す。押さずに選ばれたとき（読み込み直後の自動選択など）は補正しない。
  const pressedRef = useRef<number>();

  // 広げたカードは押した本の表紙の高さから真上へ出し、前に広げていたカードは写しを自分の行の本の表紙の高さへ真下に戻して消す。
  // 行の本は並びを変えず、カードの差し込みで上下にずれる分だけ元の位置から戻す（FLIP）。
  useLayoutEffect(() => {
    const before = beforeRef.current;
    const previous = committedIsbnRef.current;
    const pressed = pressedRef.current;
    beforeRef.current = null;
    pressedRef.current = undefined;
    committedIsbnRef.current = expandedIsbn;
    const grid = gridRef.current;
    if (expandedIsbn === previous || !before || !grid) return;
    const animates = typeof grid.animate === "function";
    if (animates) {
      grid.querySelectorAll("[data-book-leaving]").forEach((node) => node.remove());
      grid
        .querySelectorAll("[data-book-card], [data-book-hit], [data-book-expanded]")
        .forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
    }
    const coverOf = (isbn: number) =>
      grid.querySelector(`[data-book-card="${isbn}"]`)?.firstElementChild?.getBoundingClientRect();

    const anchor = expandedIsbn === undefined ? previous : pressed === expandedIsbn ? pressed : undefined;
    const anchorFrom = anchor === undefined ? undefined : before.covers.get(String(anchor));
    if (anchor !== undefined && anchorFrom) {
      grid.style.paddingBottom = "";
      const dy = coverOf(anchor)!.top - anchorFrom.top;
      const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      if (dy > room) grid.style.paddingBottom = `${dy - room}px`;
      window.scrollBy(0, dy);
    }

    if (!animates || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: 200, easing: "ease-out" };
    const move = (dx: number, dy: number) => `translate(${dx}px, ${dy}px)`;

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
        [{ transform: move(0, from.top - to.top), opacity: 0 }, { transform: "none", opacity: 1 }],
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
        [{ transform: "none", opacity }, { transform: move(0, target.top - cover.top), opacity: 0 }],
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
        if (book.isbn === selectedIsbn) return;
        pressedRef.current = book.isbn;
        onSelect(book);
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
