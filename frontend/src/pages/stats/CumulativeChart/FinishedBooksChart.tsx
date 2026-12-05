import { Icon } from "@/components/ui/Icon";
import { BaseChart } from "./BaseChart";

interface FinishedBooksChartProps {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
  periodDays?: number;
}

export const FinishedBooksChart = ({
  books,
  allLogs,
  periodDays = 30,
}: FinishedBooksChartProps) => {
  return (
    <BaseChart
      books={books}
      allLogs={allLogs}
      periodDays={periodDays}
      title={
        <>
          <Icon name="trophy" /> 累積読了冊数
        </>
      }
      color="#00873A"
      unit="冊"
      getMetricValue={(d) => d.finishedBooks}
    />
  );
};
