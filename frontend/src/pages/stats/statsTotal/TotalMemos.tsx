import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";
import { calculateTotalMemos } from "@/utils/stats-helpers";

export const TotalMemos = ({
  color,
  icon,
  allLogs,
}: {
  color: string;
  icon: ReactNode;
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  return (
    <StatsCard
      color={color}
      icon={icon}
      value={calculateTotalMemos(allLogs)}
      title="総メモ数"
    />
  );
};
