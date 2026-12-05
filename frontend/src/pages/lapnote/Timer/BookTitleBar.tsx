import { Icon } from "@/components/ui/Icon";
export const BookTitleBar = ({
  book,
  onInfoClick,
}: {
  book: Book | null;
  onInfoClick: () => void;
}) => (
  // 題名の行と時計の間は、書架で本が立つ行と同じ濃い罫の 2px の線で分ける
  <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-rule-strong">
    <div className="flex-1 min-w-0">
      <h3 className="text-sm font-black text-ink truncate">
        <Icon name="book-open-cover" /> {book?.title || "本を選択してください"}
      </h3>
    </div>
    <button
      onClick={onInfoClick}
      className="state-layer key-secondary ml-2 w-7 h-7 rounded-full flex items-center justify-center font-black text-sm flex-shrink-0"
      aria-label="Book information"
    >
      i
    </button>
  </div>
);
