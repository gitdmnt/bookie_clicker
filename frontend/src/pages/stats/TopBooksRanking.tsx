import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";
import Card from "@/components/ui/Card";
import {
  calculateBookStats,
  getTopBooksByReadingTime,
  formatSecondsToHM,
  type BookStats,
} from "@/utils/stats-helpers";

export const TopBooksRanking = ({
  books,
  allLogs,
}: {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const stats = calculateBookStats(books, allLogs);
  const topBooks = getTopBooksByReadingTime(stats, 3);

  const medals = ["first-medal", "second-medal", "third-medal"];

  return (
    <Card className="p-6">
      <h2 className="text-xl font-black mb-4">
        <Icon name="trophy" /> 最も読んだ本 TOP3
      </h2>

      {topBooks.length === 0 && (
        <p className="text-sm font-bold text-ink-soft">データなし</p>
      )}

      <div className="space-y-3">
        {topBooks.map((item, index) => (
          <div
            key={item.book.isbn}
            className="flex items-center gap-3 py-1"
          >
            <div className="text-3xl flex-shrink-0">
              {index < 3 ? <Icon name={medals[index]} /> : index + 1}
            </div>

            <BookCover
              src={item.book.imageUrl}
              title={item.book.title}
              className="h-16 w-11 shrink-0 rounded-md border border-ink object-cover text-lg"
            />

            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm line-clamp-2 mb-1">
                {item.book.title}
              </div>
              <div className="text-xs text-ink-soft line-clamp-1 mb-2">
                {item.book.authors}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-black tabular-nums">
                  {formatSecondsToHM(item.totalReadingTime).formatted}
                </span>
                <span className="text-xs font-semibold text-ink-soft">
                  ({item.totalSessions}セッション・{item.pagesRead}ページ)
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

export type { BookStats as TopBook };
