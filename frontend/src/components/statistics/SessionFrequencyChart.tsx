import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
interface SessionFrequencyData {
  month: string;
  count: number;
}

interface SessionFrequencyChartProps {
  frequencyData: SessionFrequencyData[];
}

export const SessionFrequencyChart = ({
  frequencyData,
}: SessionFrequencyChartProps) => {
  if (frequencyData.length === 0) {
    return null;
  }

  const maxCount = Math.max(...frequencyData.map((d) => d.count), 1);

  return (
    <Card className="p-6">
      <h2 className="text-xl font-black mb-4">
        <Icon name="chart-histogram" /> 月別セッション数
      </h2>

      <div className="flex items-end justify-between gap-2 h-48">
        {frequencyData.map((data, index) => (
          <div key={index} className="flex-1 flex flex-col items-center gap-2">
            <div className="flex-1 w-full flex items-end">
              <div
                className="w-full bg-green rounded-t-xl transition-all duration-500 flex items-center justify-center"
                style={{
                  height: `${(data.count / maxCount) * 100}%`,
                  minHeight: data.count > 0 ? "24px" : "0px",
                }}
              >
                {data.count > 0 && (
                  <span className="text-xs font-bold text-white">
                    {data.count}
                  </span>
                )}
              </div>
            </div>
            <div className="text-xs font-bold text-ink-soft">{data.month}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 text-xs font-semibold text-ink-soft">
        過去6ヶ月のセッション回数
      </div>
    </Card>
  );
};

export type { SessionFrequencyData };
