import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

// 書架のカードと同じ作り。箱は白い 32px 角丸を墨の 1px の線で囲み、表紙は 8px の角丸と墨の 1px の線だけにする
const label = "text-xs font-bold text-ink-soft";
const value = "text-sm font-semibold text-ink";

export const BookDisplay = ({ book }: { book: Book | null }) => {
  if (!book) {
    return (
      <div className="rounded-[32px] border border-ink bg-paper p-6 text-center">
        <div className="text-4xl mb-2 text-ink-soft">
          <Icon name="books" />
        </div>
        <p className="text-ink-soft font-semibold">本が選択されていません</p>
      </div>
    );
  }

  return (
    <div className="rounded-[32px] border border-ink bg-paper p-6">
      <div className="flex items-start gap-6">
        {/* Book Cover */}
        <div className="flex-shrink-0">
          <div className="relative">
            <BookCover
              src={book.imageUrl}
              title={book.title}
              className="h-40 w-28 rounded-lg border border-ink object-cover text-3xl"
            />
            <div className="absolute -top-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full border border-ink bg-paper text-xs text-ink">
              <Icon name="book-open-cover" />
            </div>
          </div>
        </div>

        {/* Book Info */}
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold leading-snug text-ink mb-3 line-clamp-2 md:text-2xl">
            {book.title}
          </h2>

          <div className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className={`shrink-0 ${label}`}>著者</span>
              <span className={value}>{book.authors}</span>
            </div>

            {book.publisher && (
              <div className="flex items-baseline gap-2">
                <span className={`shrink-0 ${label}`}>出版社</span>
                <span className={value}>{book.publisher}</span>
              </div>
            )}

            <div className="flex items-baseline gap-2">
              <span className={`shrink-0 ${label}`}>ページ数</span>
              <span className={`tabular-nums ${value}`}>
                {book.pageCount} ページ
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
