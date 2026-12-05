import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
import { ReadingTimeChart } from "./ReadingTimeChart";
import { PagesReadChart } from "./PagesReadChart";
import { FinishedBooksChart } from "./FinishedBooksChart";
import { TotalBooksChart } from "./TotalBooksChart";
import { useState } from "react";

const tab =
  "state-layer h-8 whitespace-nowrap rounded-full px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-green";
const tabOn = "bg-green-tint text-green";
const tabOff = "text-ink-soft";

export const CumulativeChart = ({
  books,
  allLogs,
}: {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const [selectedMetric, setSelectedMetric] = useState<
    "readingTime" | "pagesRead" | "finishedBooks" | "totalBooks"
  >("readingTime");
  const [periodDays, setPeriodDays] = useState(30);

  return (
    <Card className="p-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <h2 className="shrink-0 text-2xl font-black">
          <Icon name="chart-line-up" /> 累積推移
        </h2>
        {/* 書架の並べ方と同じタブ。選んだものだけ緑の薄い地と緑の字にし、指標と期間の組は間を空けて分ける。地のないタブの字が見出しの端に揃うよう、端のタブの余白ぶん外へ出す */}
        <div className="-ml-3 flex flex-wrap gap-x-4 gap-y-1 sm:ml-0 sm:-mr-3">
          {/* 指標選択 */}
          <div className="flex flex-wrap gap-1">
            {[
              {
                key: "readingTime" as const,
                label: (
                  <>
                    <Icon name="alarm-clock" /> 読書時間
                  </>
                ),
              },
              {
                key: "pagesRead" as const,
                label: (
                  <>
                    <Icon name="books" /> ページ数
                  </>
                ),
              },
              {
                key: "finishedBooks" as const,
                label: (
                  <>
                    <Icon name="trophy" /> 読了冊数
                  </>
                ),
              },
              {
                key: "totalBooks" as const,
                label: (
                  <>
                    <Icon name="book-open-cover" /> 蔵書数
                  </>
                ),
              },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => setSelectedMetric(item.key)}
                className={`${tab} ${selectedMetric === item.key ? tabOn : tabOff}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {/* 期間選択 */}
          <div className="flex flex-wrap gap-1">
            {[
              { days: 7, label: "7日" },
              { days: 30, label: "30日" },
              { days: 90, label: "90日" },
              { days: 365, label: "1年" },
            ].map((item) => (
              <button
                key={item.days}
                onClick={() => setPeriodDays(item.days)}
                className={`${tab} ${periodDays === item.days ? tabOn : tabOff}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {selectedMetric === "readingTime" && (
        <ReadingTimeChart
          books={books}
          allLogs={allLogs}
          periodDays={periodDays}
        />
      )}
      {selectedMetric === "pagesRead" && (
        <PagesReadChart
          books={books}
          allLogs={allLogs}
          periodDays={periodDays}
        />
      )}
      {selectedMetric === "finishedBooks" && (
        <FinishedBooksChart
          books={books}
          allLogs={allLogs}
          periodDays={periodDays}
        />
      )}
      {selectedMetric === "totalBooks" && (
        <TotalBooksChart
          books={books}
          allLogs={allLogs}
          periodDays={periodDays}
        />
      )}
    </Card>
  );
};
