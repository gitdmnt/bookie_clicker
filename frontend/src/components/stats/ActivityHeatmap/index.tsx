import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
import { Temporal } from "temporal-polyfill";

interface ActivityData {
  date: string;
  dur: number;
}

// 読まなかった日は罫の灰、読んだ日は時間が長いほど濃い緑
const getHeatmapColor = (minutes: number): string => {
  if (minutes === 0) return "bg-rule";
  if (minutes <= 60) return "bg-green/25";
  if (minutes <= 120) return "bg-green/50";
  if (minutes <= 180) return "bg-green/75";
  return "bg-green";
};

export const generateActivityData = (
  logs: { readingLog: ReadingLog; laps: Lap[] }[],
): ActivityData[] => {
  const today = Temporal.Now.plainDateISO();
  const oneYearAgo = today.subtract({ days: 364 });

  // 日付ごとの読書時間を集計
  const activityMap = new Map<string, number>();

  logs.forEach(({ readingLog }) => {
    const date = Temporal.PlainDate.from(readingLog.createdAt.toString());
    const dateStr = date.toString();
    const sessionDuration = readingLog.sessionDurationSec;
    activityMap.set(dateStr, (activityMap.get(dateStr) || 0) + sessionDuration);
  });

  // 過去365日分のデータを生成
  const days: { date: string; dur: number }[] = [];
  for (let i = 0; i < 365; i++) {
    const date = oneYearAgo.add({ days: i });
    const dateStr = date.toString();
    days.push({
      date: dateStr,
      dur: (activityMap.get(dateStr) || 0) / 60, // 分単位に変換
    });
  }

  return days;
};

const groupByWeeks = (
  activityData: ActivityData[],
): (ActivityData | { date: string; dur: undefined })[][] => {
  const result: { date: string; dur: number | undefined }[][] = [];
  let currentWeek: { date: string; dur: number | undefined }[] = [];

  if (activityData.length === 0) return result;

  // 最初の週の開始曜日を調整
  const firstDay = activityData[0];
  const firstDate = Temporal.PlainDate.from(firstDay.date);
  const dayOfWeek = firstDate.dayOfWeek; // 1 (Monday) to 7 (Sunday)

  // 最初の週を埋める
  for (let i = 1; i < dayOfWeek; i++) {
    currentWeek.push({ date: firstDay.date, dur: undefined }); // undefined は空セル
  }

  activityData.forEach((day) => {
    currentWeek.push(day);

    if (currentWeek.length === 7) {
      result.push(currentWeek);
      currentWeek = [];
    }
  });

  // 最後の週を埋める
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push({
        date: activityData[activityData.length - 1].date,
        dur: undefined,
      });
    }
    result.push(currentWeek);
  }

  return result;
};

// アクティビティヒートマップ用データ

export const ActivityHeatmap = ({
  allLogs,
}: {
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const activityData = generateActivityData(allLogs);
  const weeks = groupByWeeks(activityData);

  const days = ["日", "月", "火", "水", "木", "金", "土"];

  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-xl font-black">
        <Icon name="calendar" /> 読書活動ヒートマップ
      </h2>

      <div className="overflow-y-hidden">
        <div className="flex gap-1 justify-start items-start">
          <div className="flex flex-col gap-1">
            {days.map((day, i) => (
              <div
                key={i}
                className="h-3 text-[10px] font-bold text-ink-soft flex items-center"
              >
                {day}
              </div>
            ))}
          </div>
          <div className="flex flex-row gap-1 overflow-x-scroll">
            {weeks.map((week, weekIndex) => (
              <div key={weekIndex} className="flex flex-col gap-1">
                {week.map((day, dayIndex) =>
                  day.dur !== undefined ? (
                    <div
                      key={dayIndex}
                      className={`w-3 h-3 rounded-[3px] ${getHeatmapColor(
                        day.dur,
                      )}`}
                      title={`${day.date}: ${day.dur}分`}
                    />
                  ) : (
                    <div key={dayIndex} className="w-3 h-3" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
        <span>少</span>
        <div className="flex gap-1">
          {[0, 60, 120, 180, 240].map((level) => (
            <div
              key={level}
              className={`w-3 h-3 rounded-[3px] ${getHeatmapColor(level)}`}
            />
          ))}
        </div>
        <span>多</span>
      </div>
    </Card>
  );
};

export type { ActivityData };
