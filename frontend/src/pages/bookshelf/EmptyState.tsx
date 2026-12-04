import { Icon } from "@/components/ui/Icon";
export const EmptyState = ({
  onAction,
  message,
}: {
  onAction: () => void;
  message?: string | null;
}) => (
  // 方眼の上の知らせなので、カードと同じ白い角丸の箱に書く
  <div className="mx-auto my-8 flex w-fit max-w-full flex-col items-center gap-4 rounded-[32px] border border-ink bg-paper p-8 text-center">
    <div className="text-6xl text-ink-soft">
      <Icon name="inbox" />
    </div>
    <p className="text-2xl font-medium text-ink">
      {message || "本が見つかりません"}
    </p>
    <p className="text-sm text-ink-soft">
      タイトルや著者名、ISBNで検索するか、ライブラリを再読み込みしてください。
    </p>
    <button
      type="button"
      className="state-layer key-primary h-10 rounded-full px-6 text-sm font-bold"
      onClick={onAction}
    >
      <Icon name="refresh" /> Refresh
    </button>
  </div>
);
