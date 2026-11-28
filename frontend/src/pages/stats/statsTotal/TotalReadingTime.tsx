import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";
import {
  calculateTotalReadingTimeSec,
  formatSecondsToHM,
} from "@/utils/stats-helpers";

export const TotalReadingTime = ({
  color,
  icon,
  allLogs,
}: {
  color: string;
  icon: ReactNode;
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const totalSeconds = calculateTotalReadingTimeSec(allLogs);
  const { formatted } = formatSecondsToHM(totalSeconds);

  return (
    <StatsCard color={color} icon={icon} value={formatted} title="総読書時間" />
  );
};
