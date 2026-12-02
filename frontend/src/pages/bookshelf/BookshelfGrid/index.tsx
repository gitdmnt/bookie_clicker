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
