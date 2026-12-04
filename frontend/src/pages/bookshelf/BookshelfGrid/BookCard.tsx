import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

const SHEET = "#FFFFFF";
const RULE = "#ADA59C"; // ink.faint

/** 下に重なる紙を box-shadow で描き、本の厚みとして見せる。1 枚ごとに step だけ下へずらし、左右を 1px ずつ狭めて、縁を細い罫で引く。 */
const sheets = (count: number, step: number) =>
  Array.from({ length: count }, (_, i) => {
    const k = i + 1;
    return `0 ${k * step}px 0 ${-k}px ${SHEET}, 0 ${k * step}px 0 ${1 - k}px ${RULE}`;
  }).join(", ");

// 厚みはどの本も同じ。書架の本は 3 枚を 2px ずつ（6px）重ねる
const bookEdge = `-3px 0 6px -2px rgba(0,0,0,0.35), ${sheets(3, 2)}`;

// 角の決まり: 本、紙、木のような物は角を立て、押したり入力したりするものだけを丸める
const coverClass = "block w-24 h-36 md:w-32 md:h-48 object-cover text-3xl";
const filledButton =
  "state-layer key key-primary inline-flex h-11 items-center gap-2 rounded-full px-6 text-base font-bold";
const lineButton =
  "state-layer key-secondary inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold disabled:opacity-40";

// 書誌の題名は「本題 : 副題」「本題 = 並列題」の形で来る。題簽や背のように、本題と副題を同じ墨で一続きに組み、大きさだけで分ける
const splitTitle = (title: string) => {
  const match = title.match(/^(.+?)\s+[:=]\s+(.+)$/);
  return match ? [match[1], match[2]] : [title, ""];
};

// 選んだ本に挟まったしおり紐。表紙の上の縁から上へ出す
const Ribbon = () => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute left-3 -top-2 z-10 h-6 w-2 md:left-4 md:h-8 md:w-2.5 bg-green shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
  />
);

const Fact = ({ label, value, className = "" }: { label: string; value: string; className?: string }) => (
  <span className={`flex items-baseline gap-1 ${className}`}>
    <span className="shrink-0 text-[10px] md:text-xs font-bold text-green">{label}</span>
    <span className="truncate text-xs md:text-sm font-semibold tabular-nums text-ink">{value}</span>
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
      // 選んだ本のカード。木の枠に白い紙をはめ込む（検索欄の溝と同じ縁の線と内側の影）。上へ隠れたときは枠の下の木だけが残り、引き出す取っ手になる
      <div
        data-book-expanded={book.isbn}
        className="wood-frame border border-wood-edge p-3 [--wood-at:-1200px_-200px] shadow-[0_3px_3px_-1px_rgba(60,35,10,0.28)]"
        style={{ zIndex: 10 }}
      >
      <div className="flex flex-row gap-3 border border-wood-edge bg-paper p-3 md:gap-4 md:p-4 shadow-[inset_0_2px_3px_rgba(60,35,10,0.35)]">
        <button
          type="button"
          className="shrink-0"
          aria-label={isAddMode ? `${book.title}を追加` : `${book.title}の記録`}
        >
          <BookCover
            src={book.imageUrl}
            title={book.title}
            loading="lazy"
            className={`${coverClass} ring-1 ring-ink-faint`}
          />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-start justify-between gap-3 text-left">
          <button type="button" className="flex w-full flex-col gap-1 overflow-hidden text-left md:gap-1.5">
            {/* 書名がいちばん強く、次に著者、刊行の事実は奥付のように見出しを付けて一行に並べる */}
            <h3 className="text-ink">
              <span className="line-clamp-2 text-lg font-bold leading-snug md:text-[26px] md:leading-[34px]">
                {splitTitle(book.title)[0]}
              </span>
              {splitTitle(book.title)[1] && (
                <span className="line-clamp-1 text-xs md:text-[15px] md:leading-6">
                  {splitTitle(book.title)[1]}
                </span>
              )}
            </h3>
            <div className="line-clamp-1 text-sm font-medium text-ink md:text-base">
              {(book.authors ?? []).join(" / ")}
            </div>
            <div className="flex w-full min-w-0 flex-wrap gap-x-3">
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
                    className={lineButton}
                  />
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
        {peeking && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex h-3 translate-y-0.5 items-center justify-center text-xs leading-none text-ink"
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
          className="pointer-events-none absolute inset-0 ring-1 ring-ink-faint"
          style={{ boxShadow: bookEdge }}
        />
        {isSelected && <Ribbon />}
      </div>
    )}
  </div>
);
