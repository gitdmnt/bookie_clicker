import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";
import { calculateTotalPages } from "@/utils/stats-helpers";

export const TotalPages = ({
  color,
  icon,
  allLogs,
}: {
  color: string;
  icon: ReactNode;
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
}) => {
  const totalReadPages = calculateTotalPages(allLogs);

  return (
    <StatsCard
      color={color}
      icon={icon}
      value={totalReadPages}
      title="総読了ページ数"
    />
  );
};
