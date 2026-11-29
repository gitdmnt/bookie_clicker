import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

export const BookCard = ({
  book,
  isActive,
  onSelect,
  setPage,
  isAddMode = false,
  onCoverUploaded,
}: {
  book: Book;
  isActive: boolean;
  onSelect: () => void;
  setPage?: React.Dispatch<React.SetStateAction<number>>;
  isAddMode?: boolean;
  onCoverUploaded?: (imageUrl: string) => void;
}) => (
  <button
    className={`group my-2 ${isActive ? "w-full" : ""}`}
    type="button"
    onClick={onSelect}
  >
    <div
      className="flex flex-row gap-4 rounded-lg border-3 border-black box-content bg-nb-pink-50 shadow-brutal-pink hover:shadow-brutal-pink-lg hover:!z-20"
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
      <div className="shrink-0">
        <BookCover
          src={book.imageUrl}
          title={book.title}
          loading="lazy"
          className="w-24 h-36 object-cover rounded border-2 border-black text-3xl"
        />
      </div>
      {isActive && (
        <div
          className="flex-1 flex flex-col items-start justify-between text-left overflow-hidden min-h-0"
        >
          <div className="space-y-1.5 overflow-hidden w-full">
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
          </div>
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
              <div className="flex gap-2 w-full">
                <button
                  type="button"
                  className="flex-1 rounded-lg border-3 border-black bg-nb-blue px-3 py-1.5 text-xs font-black text-white shadow-brutal hover:shadow-brutal-sm active:shadow-none active:translate-x-[2px] active:translate-y-[2px] transition-all"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPage(0);
                  }}
                >
                  <Icon name="book-open-cover" /> 読む
                </button>
                <button
                  type="button"
                  className="flex-1 rounded-lg border-3 border-black bg-nb-purple px-3 py-1.5 text-xs font-black text-white shadow-brutal hover:shadow-brutal-sm active:shadow-none active:translate-x-[2px] active:translate-y-[2px] transition-all"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPage(2);
                  }}
                >
                  <Icon name="chart-histogram" /> 記録
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  </button>
);
