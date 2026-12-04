import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

const SHEET = "#FFFFFF";
const RULE = "#A9B1A6"; // outline-variant

/** 下に重なる紙を box-shadow で描き、本の厚みとして見せる。1 枚ごとに step だけ下へずらし、左右を 1px ずつ狭めて、縁を細い罫で引く。 */
const sheets = (count: number, step: number) =>
  Array.from({ length: count }, (_, i) => {
    const k = i + 1;
    return `0 ${k * step}px 0 ${-k}px ${SHEET}, 0 ${k * step}px 0 ${1 - k}px ${RULE}`;
  }).join(", ");

// 厚みはどの本も同じ。書架の本は 3 枚を 2px ずつ（6px）、選んだ本のカードは 3 枚を 3px ずつ重ねる
const bookEdge = `-3px 0 6px -2px rgba(0,0,0,0.35), ${sheets(3, 2)}`;
const cardEdge = sheets(3, 3);

// 角の決まり: 本、紙、木のような物は角を立て、押したり入力したりするものだけを丸める
const coverClass = "block w-24 h-36 md:w-32 md:h-48 object-cover text-3xl";
const filledButton =
  "state-layer key key-primary inline-flex h-11 items-center gap-2 rounded-full px-6 text-base font-bold";
const tonalButton =
  "state-layer key key-secondary inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold disabled:opacity-40";

// 書誌の題名は「本題 : 副題」「本題 = 並列題」の形で来る。本題を大きく、残りを副題として小さく出す
const splitTitle = (title: string) => {
  const match = title.match(/^(.+?)\s+[:=]\s+(.+)$/);
  return match ? [match[1], match[2]] : [title, ""];
};

// 選んだ本に挟まったしおり紐。表紙の上の縁から上へ出す
const Ribbon = () => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute left-3 -top-2 z-10 h-6 w-2 md:left-4 md:h-8 md:w-2.5 bg-m3-primary-container shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
  />
);

const Fact = ({ label, value, className = "" }: { label: string; value: string; className?: string }) => (
  <span className={`flex items-baseline gap-1 ${className}`}>
    <span className="shrink-0 text-[10px] md:text-xs font-bold text-m3-primary">{label}</span>
    <span className="truncate text-xs md:text-sm font-semibold tabular-nums text-m3-on-surface">{value}</span>
  </span>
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
        className="relative flex flex-row gap-4 border border-m3-outline-variant bg-m3-surface-container-lowest p-4"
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
            className={`${coverClass} ring-1 ring-m3-outline-variant`}
          />
        </button>
        <div className="flex-1 flex flex-col items-start justify-between gap-3 text-left overflow-hidden min-h-0">
          <button type="button" className="flex w-full flex-col gap-1 overflow-hidden text-left md:gap-1.5">
            {/* 扉のように、本題を大きく、副題を小さく、その下に著者を置き、刊行の事実は奥付のように見出しを付けて一行に並べる */}
            <h3 className="text-m3-on-surface">
              <span className="line-clamp-2 text-lg font-black leading-snug md:text-[28px] md:leading-9">
                {splitTitle(book.title)[0]}
              </span>
              {splitTitle(book.title)[1] && (
                <span className="mt-0.5 line-clamp-1 text-xs font-semibold text-m3-on-surface-variant md:text-base">
                  {splitTitle(book.title)[1]}
                </span>
              )}
            </h3>
            <div className="line-clamp-1 text-sm font-bold text-m3-on-surface md:text-base">
              {(book.authors ?? []).join(" / ")}
            </div>
            <div className="flex w-full min-w-0 gap-3">
              <Fact label="出版" value={book.publisher} className="min-w-0" />
              <Fact label="刊行" value={book.year ? `${book.year}年` : "不明"} className="shrink-0" />
              <Fact label="頁数" value={`${book.pageCount}`} className="shrink-0" />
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
