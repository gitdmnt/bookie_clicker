import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { BookCard } from "./BookCard";

const timing = { duration: 150, easing: "ease-out" };
const moves = (element: HTMLElement) =>
  typeof element.animate === "function" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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
  const rootRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const selectedIsbn = selectedBook?.isbn;
  const expanded = books.find((book) => book.isbn === selectedIsbn);
  const expandedIsbn = expanded?.isbn;

  // 広げたカードは書架の上端に貼り付け、下へスクロールすると著者の行が画面の上端に来るまで上へ隠す。
  // 引き出すと、そのときのスクロール位置から下へ動いた分だけ隠し直す。
  const hideRef = useRef(0);
  const pullRef = useRef<number | null>(null);
  const [peeking, setPeeking] = useState(false);
  const placeRef = useRef(() => {});
  placeRef.current = () => {
    const sticky = stickyRef.current;
    if (!sticky) return;
    let offset = hideRef.current;
    if (pullRef.current !== null) {
      pullRef.current = Math.min(pullRef.current, window.scrollY);
      offset = Math.min(offset, window.scrollY - pullRef.current);
      if (offset >= hideRef.current) pullRef.current = null;
    }
    sticky.style.top = `${-offset}px`;
    setPeeking(sticky.getBoundingClientRect().top < -0.5);
  };

  useLayoutEffect(() => {
    const sticky = stickyRef.current;
    if (!sticky) return;
    const measure = () => {
      const author = sticky.querySelector("h3")?.nextElementSibling;
      hideRef.current = author
        ? Math.max(0, author.getBoundingClientRect().top - sticky.getBoundingClientRect().top - 4)
        : 0;
      placeRef.current();
    };
    const place = () => placeRef.current();
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sticky);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place);
    };
  }, [expandedIsbn]);

  const pullOut = () => {
    const sticky = stickyRef.current!;
    const from = sticky.getBoundingClientRect().top;
    pullRef.current = window.scrollY;
    sticky.style.top = "0px";
    setPeeking(false);
    if (moves(sticky)) {
      sticky.animate(
        [{ transform: `translateY(${from - sticky.getBoundingClientRect().top}px)` }, { transform: "none" }],
        timing,
      );
    }
  };

  // 初めて選んだときと選択を外したときだけ、上端のその場で短く出し入れする。本の切り替えは中身を差し替えるだけ。
  // 外すときは描画の直前に写しを取り、元の位置に重ねて消す。
  const committedRef = useRef(expandedIsbn);
  const leavingRef = useRef<{ node: HTMLElement; rect: DOMRect } | null>(null);
  if (expandedIsbn === undefined && committedRef.current !== undefined && stickyRef.current) {
    leavingRef.current = {
      node: stickyRef.current.cloneNode(true) as HTMLElement,
      rect: stickyRef.current.getBoundingClientRect(),
    };
  }
  useLayoutEffect(() => {
    const previous = committedRef.current;
    const leaving = leavingRef.current;
    committedRef.current = expandedIsbn;
    leavingRef.current = null;
    const root = rootRef.current;
    if ((previous === undefined) === (expandedIsbn === undefined) || !root || !moves(root)) return;
    root.querySelectorAll("[data-book-leaving]").forEach((node) => node.remove());
    const hidden = { opacity: 0, transform: "translateY(-0.5rem)" };
    const shown = { opacity: 1, transform: "none" };
    if (stickyRef.current) stickyRef.current.animate([hidden, shown], timing);
    else if (leaving) {
      const { node, rect } = leaving;
      const origin = root.getBoundingClientRect();
      node.setAttribute("data-book-leaving", "");
      node.setAttribute("aria-hidden", "true");
      node.inert = true;
      Object.assign(node.style, {
        position: "absolute",
        top: `${rect.top - origin.top}px`,
        left: "0",
        width: `${rect.width}px`,
        pointerEvents: "none",
      });
      root.append(node);
      const animation = node.animate([shown, hidden], timing);
      animation.onfinish = animation.oncancel = () => node.remove();
    }
  }, [expandedIsbn]);

  const renderBook = (book: Book, isActive = false) => (
    <BookCard
      key={isActive ? "expanded" : book.isbn}
      book={book}
      isActive={isActive}
      onSelect={() => {
        if (book.isbn !== selectedIsbn) onSelect(book);
      }}
      setPage={isAddMode ? undefined : setPage}
      isAddMode={isAddMode}
      onCoverUploaded={onCoverUploaded && ((url) => onCoverUploaded(book, url))}
    />
  );

  return (
    <div ref={rootRef} className="relative">
      {expanded && (
        <div ref={stickyRef} data-book-sticky className="sticky z-40 flow-root">
          {renderBook(expanded, true)}
          {peeking && (
            <button
              type="button"
              aria-label="カードを全部見せる"
              className="absolute z-20 bottom-2 left-[calc(50%-1.25rem)] -translate-x-1/2 translate-y-1/2 rounded-lg border-3 border-black bg-white px-4 py-0.5 text-sm font-black text-black shadow-brutal-sm hover:shadow-brutal active:shadow-none transition-shadow"
              onClick={pullOut}
            >
              <Icon name="angle-small-down" />
            </button>
          )}
        </div>
      )}
      <div className="relative flex flex-wrap overflow-x-hidden">
        {books.map((book) => renderBook(book))}
      </div>
    </div>
  );
};
