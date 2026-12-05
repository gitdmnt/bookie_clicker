import { Icon } from "@/components/ui/Icon";
import { BaseChart } from "./BaseChart";

interface TotalBooksChartProps {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
  periodDays?: number;
}

export const TotalBooksChart = ({
  books,
  allLogs,
  periodDays = 30,
}: TotalBooksChartProps) => {
  return (
    <BaseChart
      books={books}
      allLogs={allLogs}
      periodDays={periodDays}
      title={
        <>
          <Icon name="book-open-cover" /> 累積蔵書数
        </>
      }
      color="#00873A"
      unit="冊"
      getMetricValue={(d) => d.totalBooks}
    />
  );
};
