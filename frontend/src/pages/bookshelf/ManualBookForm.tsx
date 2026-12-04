import { useState } from "react";

import type { ManualBookInput } from "@/utils/book";

const inputClass =
  "mt-1 h-12 w-full rounded-full border border-ink-soft bg-transparent px-4 text-sm text-ink focus:outline-none focus:border-green focus:ring-1 focus:ring-inset focus:ring-green";

/** ISBN のない本を手入力で登録するフォーム */
export const ManualBookForm = ({
  initialTitle,
  onSubmit,
  onCancel,
}: {
  initialTitle: string;
  onSubmit: (input: ManualBookInput) => void | Promise<void>;
  onCancel: () => void;
}) => {
  const [input, setInput] = useState<ManualBookInput>({
    title: initialTitle,
    authors: "",
    publisher: "",
    year: "",
    pageCount: "",
  });
  const set = (key: keyof ManualBookInput) => (value: string) =>
    setInput((prev) => ({ ...prev, [key]: value }));

  return (
    <form
      className="space-y-3 rounded-[32px] border border-ink bg-paper p-6 md:p-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (input.title.trim()) void onSubmit(input);
      }}
    >
        <h2 className="text-xl font-medium text-ink">ISBNなしで手入力登録</h2>
        <label className="block text-xs font-medium text-ink-soft">
          タイトル (必須)
          <input
            className={inputClass}
            value={input.title}
            onChange={(e) => set("title")(e.target.value)}
            required
          />
        </label>
        <label className="block text-xs font-medium text-ink-soft">
          著者 (カンマ区切り)
          <input
            className={inputClass}
            value={input.authors}
            onChange={(e) => set("authors")(e.target.value)}
          />
        </label>
        <label className="block text-xs font-medium text-ink-soft">
          出版社
          <input
            className={inputClass}
            value={input.publisher}
            onChange={(e) => set("publisher")(e.target.value)}
          />
        </label>
        <div className="flex gap-3">
          <label className="block flex-1 text-xs font-medium text-ink-soft">
            出版年
            <input
              className={inputClass}
              type="number"
              min={0}
              value={input.year}
              onChange={(e) => set("year")(e.target.value)}
            />
          </label>
          <label className="block flex-1 text-xs font-medium text-ink-soft">
            ページ数
            <input
              className={inputClass}
              type="number"
              min={0}
              value={input.pageCount}
              onChange={(e) => set("pageCount")(e.target.value)}
            />
          </label>
        </div>
        <div className="flex gap-3">
          <button
            type="submit"
            className="state-layer key-primary h-10 rounded-full px-6 text-sm font-bold"
          >
            登録
          </button>
          <button
            type="button"
            className="state-layer key-secondary h-10 rounded-full px-6 text-sm font-bold"
            onClick={onCancel}
          >
            キャンセル
          </button>
        </div>
    </form>
  );
};
