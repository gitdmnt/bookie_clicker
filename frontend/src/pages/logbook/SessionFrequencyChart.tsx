import { Icon } from "@/components/ui/Icon";
import { useMemo } from "react";
import { generateSessionFrequencyData } from "./utils";

interface SessionFrequencyChartProps {
  logs: { readingLog: ReadingLog; laps: Lap[] }[];
}

export const SessionFrequencyChart = ({ logs }: SessionFrequencyChartProps) => {
  const frequencyData = useMemo(
    () => generateSessionFrequencyData(logs),
    [logs],
  );

  if (frequencyData.length === 0) {
    return null;
  }

  const maxSessions = Math.max(...frequencyData.map((d) => d.count), 1);

  return (
    <div className="rounded-[32px] border border-ink bg-paper p-6">
      <h2 className="text-xl font-black text-ink mb-4">
        <Icon name="chart-histogram" /> 月間セッション頻度
      </h2>

      <div className="flex items-end justify-between gap-2 h-48">
        {frequencyData.map((data, index) => (
          <div key={index} className="flex-1 flex flex-col items-center gap-2">
            <div className="w-full flex flex-col justify-end h-full">
              <div
                className="w-full bg-green-tint rounded-lg border border-green transition-all duration-500 flex items-end justify-center pb-1"
                style={{ height: `${(data.count / maxSessions) * 100}%` }}
              >
                <span className="text-xs font-bold tabular-nums text-green">
                  {data.count}
                </span>
              </div>
            </div>
            <div className="text-xs font-bold text-ink-soft text-center">
              {data.month}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 text-xs font-semibold text-ink-soft">
        過去6ヶ月の読書セッション数
      </div>
    </div>
  );
};
