import { useLayoutEffect, useRef, useState } from "react";
import { BookCard } from "./BookCard";
import wood from "@/assets/wood.svg";

const timing = { duration: 150, easing: "ease-out" };
const sliding = { duration: 200, easing: "ease-out" };
const moves = (element: HTMLElement) =>
  typeof element.animate === "function" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
// 行の下端 14px が棚板。行の高さは --pitch（上の余白、表紙、本の厚み、棚板）。板は木目の画像を板の帯だけ見せ、上下の縁に濃い線を引く
const board = (from: number) => `calc(var(--pitch) - ${from}px)`;
const boardEdges = `repeating-linear-gradient(to bottom, transparent 0 ${board(14)}, #5B3B1F ${board(14)} ${board(12)}, rgba(255,255,255,0.22) ${board(12)} ${board(10)}, transparent ${board(10)} ${board(2)}, #5B3B1F ${board(2)} var(--pitch))`;
const boardMask = `repeating-linear-gradient(to bottom, transparent 0 ${board(14)}, #000 ${board(14)} var(--pitch))`;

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

  // 広げたカードは書架の上端に貼り付け、下へスクロールするとカードの下の余白と枠だけが残るまで上へ隠す。
  // 隠れているあいだはカードのどこを押しても引き出し、本を選んだときや別の本に切り替えたときも引き出す。
  // 引き出すときは隠れていた位置から滑り降ろし、そのときのスクロール位置から下へ動いた分だけ隠し直す。
  const hideRef = useRef(0);
  const pullRef = useRef<number | null>(null);
  const [peeking, setPeeking] = useState(false);
  // 貼り付いたカードの上端は、書架の上端と style.top のうち下にあるほう。style.top を変えた直後の sticky の位置は
  // スクロールイベントの中では古いままのことがあるので、カード自身でなく書架から求める。
  const stuckTop = (top: number) => Math.max(rootRef.current!.getBoundingClientRect().top, top);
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
    setPeeking(stuckTop(-offset) < -0.5);
  };

  useLayoutEffect(() => {
    const sticky = stickyRef.current;
    if (!sticky) return;
    const measure = () => {
      const card = sticky.querySelector<HTMLElement>("[data-book-expanded]");
      const style = card && getComputedStyle(card);
      hideRef.current = card && style
        ? Math.max(0, card.getBoundingClientRect().bottom - sticky.getBoundingClientRect().top
            - (parseFloat(style.paddingBottom) || 0) - (parseFloat(style.borderBottomWidth) || 0))
        : 0;
      placeRef.current();
    };
    const place = () => placeRef.current();
    // committedRef はこの後の effect で更新されるので、ここではまだ前に選んでいた本（なければ undefined）を指す。
    // 初めて選んだときは隠れた位置から引き出す。
    if (committedRef.current === undefined) pullRef.current = null;
    measure();
    if (committedRef.current !== expandedIsbn) pullOut();
    const observer = new ResizeObserver(measure);
    observer.observe(sticky);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place);
    };
  }, [expandedIsbn]);

  const slidRef = useRef(false);
  const pullOut = () => {
    const sticky = stickyRef.current!;
    const from = stuckTop(parseFloat(sticky.style.top) || 0);
    pullRef.current = window.scrollY;
    sticky.style.top = "0px";
    setPeeking(false);
    const shift = from - stuckTop(0);
    slidRef.current = shift < -0.5 && moves(sticky);
    if (slidRef.current) sticky.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], sliding);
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
    // 隠れた位置から滑り降ろしているときは、動きはそちらに任せて薄く出すだけにする。
    if (stickyRef.current) stickyRef.current.animate(slidRef.current ? [{ opacity: 0 }, { opacity: 1 }] : [hidden, shown], timing);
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
      isSelected={!isActive && book.isbn === expandedIsbn}
      peeking={isActive && peeking}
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
        <div
          ref={stickyRef}
          data-book-sticky
          className="sticky z-40 flow-root"
          onClickCapture={peeking ? (event) => {
            event.stopPropagation();
            pullOut();
          } : undefined}
        >
          {renderBook(expanded, true)}
        </div>
      )}
      {/* 書架。表紙の高さで行が揃うので、行の間隔ごとに棚板を描く */}
      <div className="relative flex flex-wrap overflow-x-hidden [--pitch:184px] md:[--pitch:232px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `${boardEdges}, url("${wood}")`,
            backgroundSize: "auto, 640px 96px",
            maskImage: boardMask,
            WebkitMaskImage: boardMask,
          }}
        />
        {books.map((book) => renderBook(book))}
      </div>
    </div>
  );
};
