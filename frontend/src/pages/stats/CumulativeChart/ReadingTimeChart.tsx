import { Icon } from "@/components/ui/Icon";
import { BaseChart } from "./BaseChart";

interface ReadingTimeChartProps {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
  periodDays?: number;
}

export const ReadingTimeChart = ({
  books,
  allLogs,
  periodDays = 30,
}: ReadingTimeChartProps) => {
  return (
    <BaseChart
      books={books}
      allLogs={allLogs}
      periodDays={periodDays}
      title={
        <>
          <Icon name="alarm-clock" /> 累積読書時間
        </>
      }
      color="#00873A"
      unit="分"
      getMetricValue={(d) => d.readingTime}
    />
  );
};
