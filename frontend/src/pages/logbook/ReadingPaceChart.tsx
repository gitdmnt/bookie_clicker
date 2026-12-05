import { Icon } from "@/components/ui/Icon";
import { useMemo } from "react";
import { generateReadingPaceData } from "./utils";

interface ReadingPaceChartProps {
  logs: { readingLog: ReadingLog; laps: Lap[] }[];
}

export const ReadingPaceChart = ({ logs }: ReadingPaceChartProps) => {
  const paceData = useMemo(() => generateReadingPaceData(logs), [logs]);

  if (paceData.length === 0) {
    return null;
  }

  const maxPages = Math.max(...paceData.map((d) => d.pages), 1);

  return (
    <div className="rounded-[32px] border border-ink bg-paper p-6">
      <h2 className="text-xl font-black text-ink mb-4">
        <Icon name="chart-line-up" /> 週間読書ペース
      </h2>

      <div className="space-y-3">
        {paceData.map((data, index) => (
          <div key={index} className="flex items-center gap-3">
            <div className="w-16 text-xs font-bold text-ink-soft flex-shrink-0">
              {data.week}
            </div>
            <div className="flex-1 relative">
              <div className="h-8 rounded-full border border-ink bg-paper overflow-hidden">
                <div
                  className="h-full bg-green-tint transition-all duration-500 flex items-center justify-end pr-2"
                  style={{ width: `${(data.pages / maxPages) * 100}%` }}
                >
                  {data.pages > 0 && (
                    <span className="text-xs font-bold tabular-nums text-green">
                      {data.pages}p
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 text-xs font-semibold text-ink-soft">
        過去8週間の読書ページ数
      </div>
    </div>
  );
};
