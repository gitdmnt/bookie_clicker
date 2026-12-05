import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
import { calculateTimeSlotDistribution } from "@/pages/stats/utils";

interface TimeSlot {
  slot: string;
  count: number;
  percentage: number;
}

const slotIcons: { [key: string]: string } = {
  朝: "sunrise",
  昼: "sun",
  夕方: "sunset",
  夜: "moon",
};

export const TimeSlotDistribution = ({
  allLogs,
}: {
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const distribution = calculateTimeSlotDistribution(allLogs);

  return (
    <Card className="p-6">
      <h2 className="text-xl font-black mb-4">
        <Icon name="clock" /> よく読む時間帯
      </h2>

      {distribution.length === 0 && (
        <p className="text-sm font-bold text-ink-soft">データなし</p>
      )}

      <div className="space-y-3">
        {distribution.map((item) => (
          <div key={item.slot}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">
                  <Icon name={slotIcons[item.slot]} />
                </span>
                <span className="text-sm font-bold">
                  {item.slot}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-ink-soft">
                  {item.count}回
                </span>
                <span className="text-lg font-black tabular-nums">
                  {item.percentage}%
                </span>
              </div>
            </div>
            {/* 時間帯は名前とアイコンで見分けるので、棒はどれも罫の灰の溝に同じ緑で引く */}
            <div className="relative h-6 rounded-full bg-rule overflow-hidden">
              <div
                className="h-full rounded-full bg-green transition-all duration-500"
                style={{ width: `${item.percentage}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 text-xs font-semibold text-ink-soft">
        時間帯別の読書セッション分布
      </div>
    </Card>
  );
};

export type { TimeSlot };
