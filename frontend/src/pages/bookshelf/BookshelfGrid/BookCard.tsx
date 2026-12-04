import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

const SHEET = "#FFFFFF";
const RULE = "#C2C8BD"; // M3 の outline-variant

/** 下に重なる紙を box-shadow で描き、本の厚みとして見せる。1 枚ごとに step だけ下へずらし、左右を 1px ずつ狭めて、縁を細い罫で引く。 */
const sheets = (count: number, step: number) =>
  Array.from({ length: count }, (_, i) => {
    const k = i + 1;
    return `0 ${k * step}px 0 ${-k}px ${SHEET}, 0 ${k * step}px 0 ${1 - k}px ${RULE}`;
  }).join(", ");

// 厚みはどの本も同じ。書架の本は 3 枚を 2px ずつ（6px）、選んだ本のカードは 3 枚を 3px ずつ重ねる
const bookEdge = `-3px 0 6px -2px rgba(0,0,0,0.35), ${sheets(3, 2)}`;
const cardEdge = sheets(3, 3);

const coverClass = "block w-24 h-36 md:w-32 md:h-48 object-cover text-3xl";
const filledButton =
  "state-layer h-10 rounded-full bg-m3-primary px-6 text-sm font-medium text-m3-on-primary";
const tonalButton =
  "state-layer h-10 rounded-full bg-m3-secondary-container px-6 text-sm font-medium text-m3-on-secondary-container disabled:opacity-40";

// 選んだ本に挟まったしおり紐。表紙の上の縁から上へ出す
const Ribbon = () => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute left-3 -top-2 z-10 h-6 w-2 md:left-4 md:h-8 md:w-2.5 rounded-t-sm bg-m3-primary shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
  />
);

export const BookCard = ({
  book,
  isActive,
  isSelected = false,
  onSelect,
  setPage,
  isAddMode = false,
  peeking = false,
  onCoverUploaded,
}: {
  book: Book;
  isActive: boolean;
  isSelected?: boolean;
  peeking?: boolean;
  onSelect: () => void;
  setPage?: React.Dispatch<React.SetStateAction<number>>;
  isAddMode?: boolean;
  onCoverUploaded?: (imageUrl: string) => void;
}) => (
  <div
    className={`group ${isActive ? "mt-1 mb-4 w-full" : "relative pt-5 pb-5"}`}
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
        className="peer absolute top-0 bottom-0 left-0 -right-12 md:-right-16"
        style={{ zIndex: 30 }}
        aria-label={isAddMode ? `${book.title}を追加` : `${book.title}を選択`}
      />
    )}
    {isActive ? (
      <div
        data-book-expanded={book.isbn}
        className="relative flex flex-row gap-4 rounded-xl border border-m3-outline-variant bg-m3-surface-container-lowest p-4"
        style={{ zIndex: 10, boxShadow: cardEdge }}
      >
        <button
          type="button"
          className="shrink-0"
          aria-label={isAddMode ? `${book.title}を追加` : `${book.title}の記録`}
        >
          <BookCover
            src={book.imageUrl}
            title={book.title}
            loading="lazy"
            className={`${coverClass} rounded-sm ring-1 ring-m3-outline-variant`}
          />
        </button>
        <div className="flex-1 flex flex-col items-start justify-between gap-3 text-left overflow-hidden min-h-0">
          <button type="button" className="space-y-1 overflow-hidden w-full text-left">
            <h3 className="text-base md:text-[22px] md:leading-7 font-bold text-m3-on-surface leading-snug line-clamp-2">
              {book.title}
            </h3>
            <div className="text-xs md:text-sm text-m3-on-surface-variant line-clamp-1">
              {(book.authors ?? []).join(" / ")}
            </div>
            <div className="text-xs md:text-sm text-m3-on-surface-variant tabular-nums line-clamp-1">
              {book.publisher}／{book.year ? `${book.year}年` : "出版年不明"}／{book.pageCount}頁
            </div>
          </button>
          {isAddMode ? (
            <button
              type="button"
              className={filledButton}
              onClick={(e) => {
                e.stopPropagation();
                onSelect();
              }}
            >
              この本を追加
            </button>
          ) : setPage ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={filledButton}
                onClick={(e) => {
                  e.stopPropagation();
                  setPage(0);
                }}
              >
                <Icon name="book-open-cover" /> 読む
              </button>
              {!book.imageUrl && onCoverUploaded && (
                <div className="w-auto">
                  <CoverUploadButton
                    isbn={book.isbn}
                    onUploaded={onCoverUploaded}
                    className={tonalButton}
                  />
                </div>
              )}
            </div>
          ) : null}
        </div>
        {peeking && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex h-4 items-center justify-center text-xs text-m3-on-surface-variant"
          >
            <Icon name="angle-small-down" />
          </span>
        )}
      </div>
    ) : (
      <div
        data-book-card={book.isbn}
        className={`relative -mr-12 md:-mr-16 pointer-events-none transition-transform peer-hover:!z-20 peer-focus-visible:!z-20 ${isSelected ? "-translate-y-3" : ""}`}
        style={{ zIndex: 1 }}
      >
        <BookCover src={book.imageUrl} title={book.title} loading="lazy" className={coverClass} />
        {/* 地の小口。下に紙を重ねて本の厚みとして見せる。左の影は前の本への重なりを示す */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 ring-1 ring-m3-outline-variant"
          style={{ boxShadow: bookEdge }}
        />
        {isSelected && <Ribbon />}
      </div>
    )}
  </div>
);
