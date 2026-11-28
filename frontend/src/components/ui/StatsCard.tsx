import type { ReactNode } from "react";
import Card from "@/components/ui/Card";

export const StatsCard = ({
  color,
  icon,
  value,
  title,
}: {
  color: string;
  icon?: ReactNode;
  value: number | string;
  title: string;
}) => (
  <Card variant="default">
    <div className="text-center flex flex-col items-center gap-2">
      <div className={`text-4xl font-black ${color}`}>
        {icon} {value}
      </div>
      <div className="text-xs font-bold text-gray-600">{title}</div>
    </div>
  </Card>
);
