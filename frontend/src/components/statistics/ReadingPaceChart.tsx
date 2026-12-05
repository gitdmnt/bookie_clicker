import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
interface ReadingPaceData {
  week: string;
  pages: number;
}

interface ReadingPaceChartProps {
  paceData: ReadingPaceData[];
}

export const ReadingPaceChart = ({ paceData }: ReadingPaceChartProps) => {
  if (paceData.length === 0) {
    return null;
  }

  const maxPages = Math.max(...paceData.map((d) => d.pages), 1);

  return (
    <Card className="p-6">
      <h2 className="text-xl font-black mb-4">
        <Icon name="chart-line-up" /> 週間読書ペース
      </h2>

      <div className="space-y-3">
        {paceData.map((data, index) => (
          <div key={index} className="flex items-center gap-3">
            <div className="w-16 text-xs font-bold text-ink-soft flex-shrink-0">
              {data.week}
            </div>
            <div className="flex-1 relative">
              <div className="h-8 rounded-full bg-rule overflow-hidden">
                <div
                  className="h-full rounded-full bg-green transition-all duration-500 flex items-center justify-end pr-3"
                  style={{ width: `${(data.pages / maxPages) * 100}%` }}
                >
                  {data.pages > 0 && (
                    <span className="text-xs font-bold text-white">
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
    </Card>
  );
};

export type { ReadingPaceData };
