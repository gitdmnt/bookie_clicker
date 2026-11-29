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
  <div
    className={`my-2 ${isActive ? "w-full" : ""}`}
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
      <button
        type="button"
        aria-label={isAddMode ? `${book.title}を追加` : `${book.title}の記録`}
        className="absolute inset-0 w-full h-full rounded-lg"
        onClick={() => {
          onSelect();
          if (!isAddMode) setPage?.(2);
        }}
      />
      <div className="shrink-0 pointer-events-none">
        <BookCover
          src={book.imageUrl}
          title={book.title}
          loading="lazy"
          className="w-24 h-36 object-cover rounded border-2 border-black text-3xl"
        />
      </div>
      {isActive && (
        <div className="flex-1 flex flex-col items-start justify-between text-left overflow-hidden min-h-0 pointer-events-none">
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
          {!isAddMode && !book.imageUrl && onCoverUploaded && (
            <div className="relative pointer-events-auto w-full mb-10">
              <CoverUploadButton
                isbn={book.isbn}
                onUploaded={onCoverUploaded}
                className="w-full rounded-lg border-3 border-black bg-white px-3 py-1.5 text-xs font-black text-black shadow-brutal-sm disabled:opacity-50"
              />
            </div>
          )}
        </div>
      )}
      {!isAddMode && setPage && (
        <button
          type="button"
          aria-label={isActive ? "読む" : `${book.title}を読む`}
          className={`absolute bottom-1 rounded-lg border-2 border-black bg-blue-100 px-2 py-1 text-xs font-black text-black ${isActive ? "right-4" : "left-1"}`}
          onClick={() => {
            onSelect();
            setPage(0);
          }}
        >
          読む
        </button>
      )}
    </div>
  </div>
);
