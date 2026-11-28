import type { ReactNode } from "react";
import { StatsCard } from "@/components/ui/StatsCard";

export const TotalBooks = ({
  color,
  icon,
  books,
}: {
  color: string;
  icon: ReactNode;
  books: Book[];
}) => {
  return (
    <StatsCard
      color={color}
      icon={icon}
      value={books.length}
      title="総書籍数"
    />
  );
};
