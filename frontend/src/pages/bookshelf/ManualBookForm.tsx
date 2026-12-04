import { useState } from "react";

import type { ManualBookInput } from "@/utils/book";

const inputClass =
  "mt-1 h-12 w-full rounded border border-m3-outline bg-transparent px-4 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary focus:ring-1 focus:ring-inset focus:ring-m3-primary";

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
      className="space-y-3 rounded-xl border border-m3-outline-variant bg-m3-surface-container-lowest p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (input.title.trim()) void onSubmit(input);
      }}
    >
      <h2 className="text-xl font-medium text-m3-on-surface">ISBNなしで手入力登録</h2>
      <label className="block text-xs font-medium text-m3-on-surface-variant">
        タイトル (必須)
        <input
          className={inputClass}
          value={input.title}
          onChange={(e) => set("title")(e.target.value)}
          required
        />
      </label>
      <label className="block text-xs font-medium text-m3-on-surface-variant">
        著者 (カンマ区切り)
        <input
          className={inputClass}
          value={input.authors}
          onChange={(e) => set("authors")(e.target.value)}
        />
      </label>
      <label className="block text-xs font-medium text-m3-on-surface-variant">
        出版社
        <input
          className={inputClass}
          value={input.publisher}
          onChange={(e) => set("publisher")(e.target.value)}
        />
      </label>
      <div className="flex gap-3">
        <label className="block flex-1 text-xs font-medium text-m3-on-surface-variant">
          出版年
          <input
            className={inputClass}
            type="number"
            min={0}
            value={input.year}
            onChange={(e) => set("year")(e.target.value)}
          />
        </label>
        <label className="block flex-1 text-xs font-medium text-m3-on-surface-variant">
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
          className="state-layer h-10 rounded-full bg-m3-primary px-6 text-sm font-medium text-m3-on-primary"
        >
          登録
        </button>
        <button
          type="button"
          className="state-layer h-10 rounded-full bg-m3-secondary-container px-6 text-sm font-medium text-m3-on-secondary-container"
          onClick={onCancel}
        >
          キャンセル
        </button>
      </div>
    </form>
  );
};
