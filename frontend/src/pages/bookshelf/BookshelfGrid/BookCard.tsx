import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";

import { CoverUploadButton } from "@/components/ui/CoverUploadButton";

// 角の決まり: 箱（カード）は 32px、中に置く物（表紙）は 8px、押せるものは丸い端。表紙は厚みを付けず、墨の 1px の線で囲む。
// 線は箱の外に出る ring でなく内側の border で引き、書架の overflow で切られず、画像の角との間に隙間も出さない
const coverClass = "block w-24 h-36 md:w-32 md:h-48 rounded-lg object-cover text-3xl border border-ink";
const filledButton =
  "state-layer key-primary inline-flex h-11 items-center gap-2 rounded-full px-6 text-base font-bold";
const lineButton =
  "state-layer key-secondary inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold disabled:opacity-40";

// 書誌の題名は「本題 : 副題」「本題 = 並列題」の形で来る。題簽や背のように、本題と副題を同じ墨で一続きに組み、大きさだけで分ける
const splitTitle = (title: string) => {
  const match = title.match(/^(.+?)\s+[:=]\s+(.+)$/);
  return match ? [match[1], match[2]] : [title, ""];
};

// 書架の表紙は後の本が前の本の右半分に重なる。上の表紙は、下の表紙へ左にぼかさない薄い墨の影を 4px 落とす。
// 影は表紙と同じ角丸の板を左へずらし、表紙の左の縁より右を切って縁の外だけ見せる。行の最初の本の影は書架の左端
// （overflow-x-hidden）で切れるので、影は下に表紙がある所にだけ出る。持ち上げた本の影は棚に置いた高さに残し、
// 持ち上げた本の次の本の影は、下の表紙が上がって空いた下の 12px を除く
const Shade = ({ lifted }: { lifted: boolean }) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none absolute -left-1 -z-10 w-full rounded-lg bg-ink/20 [clip-path:inset(0_calc(100%-4px)_0_0)] [[data-lifted]+*_&]:bottom-3 ${lifted ? "top-3 -bottom-3" : "inset-y-0"}`}
  />
);

// 選んだ本に挟んだ付箋。表紙の裏から上の縁へ見出しのように出し、出た所だけ見せる。上の角は丸め、下は表紙に隠す
const Tab = () => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute left-3 -top-2 -z-10 h-4 w-8 md:left-4 md:w-10 rounded-t-md border border-ink bg-green"
  />
);

const Fact = ({ label, value, className = "" }: { label: string; value: string; className?: string }) => (
  <span className={`flex items-baseline gap-1 ${className}`}>
    <span className="shrink-0 text-[10px] md:text-xs font-bold text-ink-soft">{label}</span>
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
    data-lifted={isSelected || undefined}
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
      // 選んだ本のカード。白い角丸の箱を墨の 1px の線で囲む。上へ隠れたときは箱の下の余白（pb-3）と線だけが残り、引き出す取っ手になる
      <div
        data-book-expanded={book.isbn}
        className="relative rounded-[32px] border border-ink bg-paper px-6 pb-3 pt-6 shadow-[0_0_0_4px_theme(colors.paper)] md:px-7 md:pt-7"
        style={{ zIndex: 10 }}
      >
      <div className="flex flex-row gap-3 pb-3 md:gap-4 md:pb-4">
        <button
          type="button"
          className="shrink-0"
          aria-label={isAddMode ? `${book.title}を追加` : `${book.title}の記録`}
        >
          <BookCover
            src={book.imageUrl}
            title={book.title}
            loading="lazy"
            className={coverClass}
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
        <Shade lifted={isSelected} />
        {isSelected && <Tab />}
      </div>
    )}
  </div>
);
