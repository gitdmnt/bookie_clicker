import { Icon } from "@/components/ui/Icon";
import { BaseChart } from "./BaseChart";

interface PagesReadChartProps {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
  periodDays?: number;
}

export const PagesReadChart = ({
  books,
  allLogs,
  periodDays = 30,
}: PagesReadChartProps) => {
  return (
    <BaseChart
      books={books}
      allLogs={allLogs}
      periodDays={periodDays}
      title={
        <>
          <Icon name="books" /> 累積読了ページ数
        </>
      }
      color="#00873A"
      unit="ページ"
      getMetricValue={(d) => d.pagesRead}
    />
  );
};
