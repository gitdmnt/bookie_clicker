import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";

export const TotalSessions = ({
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
      value={allLogs.length}
      title="総セッション数"
    />
  );
};
