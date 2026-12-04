import { Icon } from "@/components/ui/Icon";
export const EmptyState = ({
  onAction,
  message,
}: {
  onAction: () => void;
  message?: string | null;
}) => (
  <div className="flex h-80 flex-col items-center justify-center gap-4 p-8 text-center">
    <div className="text-6xl text-m3-on-surface-variant">
      <Icon name="inbox" />
    </div>
    <p className="text-2xl font-medium text-m3-on-surface">
      {message || "本が見つかりません"}
    </p>
    <p className="text-sm text-m3-on-surface-variant">
      タイトルや著者名、ISBNで検索するか、ライブラリを再読み込みしてください。
    </p>
    <button
      type="button"
      className="state-layer key key-secondary h-10 rounded-full px-6 text-sm font-bold"
      onClick={onAction}
    >
      <Icon name="refresh" /> Refresh
    </button>
  </div>
);
