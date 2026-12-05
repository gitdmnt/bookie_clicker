import { Icon } from "@/components/ui/Icon";
import Card from "@/components/ui/Card";
interface TopSession {
  date: string;
  duration: number;
  pages: number;
}

interface TopSessionsRankingProps {
  topSessions: TopSession[];
}

const formatTime = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

export const TopSessionsRanking = ({
  topSessions,
}: TopSessionsRankingProps) => {
  if (topSessions.length === 0) {
    return null;
  }

  const medals = ["first-medal", "second-medal", "third-medal"];

  return (
    <Card className="p-6">
      <h2 className="text-xl font-black mb-4">
        <Icon name="trophy" /> 最長セッション TOP5
      </h2>

      <div className="space-y-3">
        {topSessions.map((session, index) => (
          <div
            key={index}
            className="flex items-center gap-3 py-1"
          >
            <div className="text-2xl flex-shrink-0">
              {index < 3 ? <Icon name={medals[index]} /> : index + 1}
            </div>
            <div className="flex-1">
              <div className="text-lg font-black tabular-nums">
                {formatTime(session.duration)}
              </div>
              <div className="text-xs font-semibold text-ink-soft">
                {session.date} • {session.pages}ページ
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

export type { TopSession };
