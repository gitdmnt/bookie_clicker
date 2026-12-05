import { Icon } from "@/components/ui/Icon";
import { useState } from "react";
import { formatTime, formatDateTime } from "./utils";

interface MemoCardProps {
  lap: Lap;
}

export const MemoCard = ({ lap }: MemoCardProps) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // 箱の中の箱。外の 32px の角丸と同心になるよう 16px の角丸にし、線は外の箱より一段薄い罫の濃い線にする
  return (
    <div
      className="state-layer rounded-2xl border border-rule-strong bg-paper p-4 text-ink cursor-pointer"
      onClick={() => setIsExpanded(!isExpanded)}
    >
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0">
          <div className="min-w-16 rounded-full border border-ink px-3 py-0.5 text-center text-sm font-bold tabular-nums text-ink">
            p.{lap.refPage}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-semibold text-ink-soft">
              {formatDateTime(lap.createdAt)}
            </span>
            <span className="text-xs font-bold tabular-nums text-ink-soft">
              <Icon name="stopwatch" /> {formatTime(lap.elapsedMs / 1000)}
            </span>
          </div>

          {lap.note ? (
            <div
              className={`text-sm text-ink leading-relaxed ${!isExpanded ? "line-clamp-3" : ""}`}
            >
              {lap.note}
            </div>
          ) : (
            <div className="text-sm text-ink-soft">メモなし</div>
          )}

          {!isExpanded && lap.note && lap.note.length > 100 && (
            <div className="mt-2 text-xs font-bold text-green">
              クリックして続きを読む...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
