import { Icon } from "@/components/ui/Icon";
import { useMemo } from "react";
import { formatReadingTime, formatDateTime } from "./utils";

interface TopSessionsRankingProps {
  logs: { readingLog: ReadingLog; laps: Lap[] }[];
}

export const TopSessionsRanking = ({ logs }: TopSessionsRankingProps) => {
  const topSessions = useMemo(() => {
    return [...logs]
      .sort(
        (a, b) =>
          b.readingLog.sessionDurationSec - a.readingLog.sessionDurationSec,
      )
      .slice(0, 5);
  }, [logs]);

  if (topSessions.length === 0) {
    return null;
  }

  const medals = ["first-medal", "second-medal", "third-medal"];

  return (
    <div className="rounded-[32px] border border-ink bg-paper p-6">
      <h2 className="text-xl font-black text-ink mb-4">
        <Icon name="trophy" /> 最長セッション TOP5
      </h2>

      <div className="space-y-3">
        {topSessions.map((session, index) => {
          const pages = session.readingLog.page[1] - session.readingLog.page[0];
          return (
            <div
              key={session.readingLog.id}
              className="flex items-center gap-3 p-3 rounded-2xl border border-rule-strong bg-paper"
            >
              <div className="text-2xl flex-shrink-0">
                {index < 3 ? <Icon name={medals[index]} /> : index + 1}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg font-bold text-ink">
                    {formatReadingTime(session.readingLog.sessionDurationSec)}
                  </span>
                  <span className="text-xs font-semibold text-ink-soft">
                    ({pages}ページ)
                  </span>
                </div>
                <div className="text-xs text-ink-soft">
                  {formatDateTime(session.readingLog.createdAt)}
                </div>
                <div className="text-xs font-bold text-ink-soft mt-1">
                  p.{session.readingLog.page[0]} - p.
                  {session.readingLog.page[1]}
                </div>
              </div>

              <div className="flex-shrink-0">
                <div className="px-2 py-1 rounded-full border border-ink bg-paper text-xs font-bold text-ink">
                  {session.laps.length} laps
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 text-xs font-semibold text-ink-soft">
        これまでで最も長く読んだセッション
      </div>
    </div>
  );
};
