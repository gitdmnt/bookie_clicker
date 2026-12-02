import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

export const BookCard = ({
  book,
  isActive,
  onSelect,
  setPage,
  isAddMode = false,
  peeking = false,
  onCoverUploaded,
}: {
  book: Book;
  isActive: boolean;
  peeking?: boolean;
  onSelect: () => void;
  setPage?: React.Dispatch<React.SetStateAction<number>>;
  isAddMode?: boolean;
  onCoverUploaded?: (imageUrl: string) => void;
}) => (
  <div
    className={`group my-2 ${isActive ? "w-full" : "relative"}`}
    onClick={() => {
      if (isActive && !isAddMode) setPage?.(2);
      else onSelect();
    }}
  >
    {/* 折り畳んだカードは、透明な当たり判定を基準の重なり順（後の本が上）で表紙の層より上に置き、前に出た表紙にマウスを奪わせない */}
    {!isActive && (
      <button
        type="button"
        data-book-hit
        className="peer absolute top-0 bottom-0 left-0 -right-12"
        style={{ zIndex: 30 }}
        aria-label={isAddMode ? `${book.title}を追加` : `${book.title}を選択`}
      />
    )}
    <div
      data-book-card={isActive ? undefined : book.isbn}
      data-book-expanded={isActive ? book.isbn : undefined}
      className={`flex flex-row gap-4 rounded-lg border-3 border-black box-content bg-nb-pink-50 shadow-brutal-pink ${isActive ? "hover:shadow-brutal-pink-lg" : "pointer-events-none peer-hover:!z-20 peer-focus-visible:!z-20"}`}
      style={{
        width: isActive ? "calc(100% - 2.5rem)" : "6rem",
        marginRight: isActive ? "0rem" : "-3rem",
        padding: isActive ? "1rem" : "0.25rem",
        position: "relative",
        zIndex: isActive ? 10 : 1,
        backgroundColor: isActive ? undefined : "white",
        boxShadow: isActive ? undefined : "2px 2px 0 black",
      }}
    >
      {isActive ? (
        <button
          type="button"
          className="shrink-0"
          aria-label={isAddMode ? `${book.title}を追加` : `${book.title}の記録`}
        >
          <BookCover
            src={book.imageUrl}
            title={book.title}
            loading="lazy"
            className="w-24 h-36 object-cover rounded border-2 border-black text-3xl"
          />
        </button>
      ) : (
        <div className="shrink-0">
          <BookCover
            src={book.imageUrl}
            title={book.title}
            loading="lazy"
            className="w-24 h-36 object-cover rounded border-2 border-black text-3xl"
          />
        </div>
      )}
      {isActive && (
        <div className="flex-1 flex flex-col items-start justify-between text-left overflow-hidden min-h-0">
          <button type="button" className="space-y-1.5 overflow-hidden w-full text-left">
            <h3 className="text-base font-black text-black leading-tight line-clamp-2">
              {book.title}
            </h3>
            <div className="text-xs font-bold text-nb-pink-600 line-clamp-1">
              {(book.authors ?? []).join(" / ")}
            </div>
            <div className="text-xs font-semibold text-gray-600 line-clamp-1">
              {book.publisher} ・ {book.year ?? "出版年不明"} ・ {book.pageCount}
              ページ
            </div>
          </button>
          {isAddMode ? (
            <button
              type="button"
              className="w-full rounded-lg border-3 border-black bg-nb-yellow px-3 py-2 text-sm font-black text-black shadow-brutal hover:shadow-brutal-sm active:shadow-none active:translate-x-[2px] active:translate-y-[2px] transition-all"
              onClick={(e) => {
                e.stopPropagation();
                onSelect();
              }}
            >
              <Icon name="books" /> この本を追加
            </button>
          ) : setPage ? (
            <div className="flex flex-col gap-2 w-full">
              {!book.imageUrl && onCoverUploaded && (
                <CoverUploadButton
                  isbn={book.isbn}
                  onUploaded={onCoverUploaded}
                  className="w-full rounded-lg border-3 border-black bg-white px-3 py-1.5 text-xs font-black text-black shadow-brutal-sm disabled:opacity-50"
                />
              )}
              <button
                type="button"
                className="w-full rounded-lg border-3 border-black bg-nb-blue px-3 py-1.5 text-xs font-black text-white shadow-brutal hover:shadow-brutal-sm active:shadow-none active:translate-x-[2px] active:translate-y-[2px] transition-all"
                onClick={(e) => {
                  e.stopPropagation();
                  setPage(0);
                }}
              >
                <Icon name="book-open-cover" /> 読む
              </button>
            </div>
          ) : null}
        </div>
      )}
      {peeking && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 flex h-4 items-center justify-center text-xs text-nb-pink-600"
        >
          <Icon name="angle-small-down" />
        </span>
      )}
    </div>
  </div>
);
