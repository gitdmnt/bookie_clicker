import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";
import { calculateStreak } from "@/utils/stats-helpers";

export const StreakDays = ({
  color,
  icon,
  allLogs,
}: {
  color: string;
  icon: ReactNode;
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const streak = calculateStreak(allLogs);

  return (
    <StatsCard color={color} icon={icon} value={streak} title="連続読書日数" />
  );
};
