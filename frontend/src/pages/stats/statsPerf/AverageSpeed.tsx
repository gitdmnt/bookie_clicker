import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";
import {
  calculateAverageReadingSpeed,
  calculateTotalPages,
  calculateTotalReadingTimeSec,
} from "@/utils/stats-helpers";

export const AverageSpeed = ({
  color,
  icon,
  allLogs,
}: {
  color: string;
  icon: ReactNode;
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const totalPages = calculateTotalPages(allLogs);
  const totalSeconds = calculateTotalReadingTimeSec(allLogs);
  const averageSpeed = calculateAverageReadingSpeed(totalPages, totalSeconds);

  return (
    <StatsCard
      color={color}
      icon={icon}
      value={averageSpeed}
      title="平均速度(分/ページ)"
    />
  );
};
