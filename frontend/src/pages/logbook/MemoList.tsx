import { Icon } from "@/components/ui/Icon";
import { MemoCard } from "./MemoCard";

interface MemoListProps {
  laps: Lap[];
  sortBy: "date" | "page";
  onSortChange: (sort: "date" | "page") => void;
}

export const MemoList = ({ laps, sortBy, onSortChange }: MemoListProps) => {
  return (
    // 書架のカードと同じ白い 32px 角丸の箱。見出しの行と、巻物になるメモの列は罫の線で分ける
    <div className="rounded-[32px] border border-ink bg-paper">
      <div className="px-5 pt-5 pb-4 border-b border-rule md:px-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="shrink-0 text-xl font-black text-ink">
            <Icon name="memo" /> 読書メモ
          </h2>

          {/* 並べ方の切り替え。書架の並べ方のタブと同じく、選んだほうだけ緑の薄い地と緑の字にする */}
          <div className="-mr-2 flex">
            <button
              onClick={() => onSortChange("date")}
              className={`state-layer h-9 rounded-full px-4 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-green ${
                sortBy === "date" ? "bg-green-tint text-green" : "text-ink-soft"
              }`}
            >
              <Icon name="calendar" /> 日時順
            </button>
            <button
              onClick={() => onSortChange("page")}
              className={`state-layer h-9 rounded-full px-4 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-green ${
                sortBy === "page" ? "bg-green-tint text-green" : "text-ink-soft"
              }`}
            >
              <Icon name="book-open-cover" /> ページ順
            </button>
          </div>
        </div>
      </div>

      {/* 巻物の窓を箱の線から離し、流れるメモが下の角丸に掛からないようにする */}
      <div className="m-4 max-h-[600px] overflow-y-auto space-y-3 md:m-5">
        {laps.length > 0 ? (
          laps.map((lap) => <MemoCard key={lap.id} lap={lap} />)
        ) : (
          <div className="text-center py-12 text-ink-soft">
            <div className="text-4xl mb-2">
              <Icon name="inbox" />
            </div>
            <div className="font-semibold">まだメモがありません</div>
          </div>
        )}
      </div>
    </div>
  );
};
