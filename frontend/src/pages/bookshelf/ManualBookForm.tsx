import { useState } from "react";

import type { ManualBookInput } from "@/utils/book";

const inputClass =
  "w-full rounded-lg border-3 border-black bg-white px-3 py-2 text-sm font-bold text-black focus:outline-none focus:ring-4 focus:ring-nb-pink-200";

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
      className="space-y-3 rounded-lg border-3 border-black bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (input.title.trim()) void onSubmit(input);
      }}
    >
      <h2 className="text-xl font-black text-black">ISBNなしで手入力登録</h2>
      <label className="block text-xs font-black">
        タイトル (必須)
        <input
          className={inputClass}
          value={input.title}
          onChange={(e) => set("title")(e.target.value)}
          required
        />
      </label>
      <label className="block text-xs font-black">
        著者 (カンマ区切り)
        <input
          className={inputClass}
          value={input.authors}
          onChange={(e) => set("authors")(e.target.value)}
        />
      </label>
      <label className="block text-xs font-black">
        出版社
        <input
          className={inputClass}
          value={input.publisher}
          onChange={(e) => set("publisher")(e.target.value)}
        />
      </label>
      <div className="flex gap-3">
        <label className="block flex-1 text-xs font-black">
          出版年
          <input
            className={inputClass}
            type="number"
            min={0}
            value={input.year}
            onChange={(e) => set("year")(e.target.value)}
          />
        </label>
        <label className="block flex-1 text-xs font-black">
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
          className="rounded-lg border-3 border-black bg-nb-pink-400 px-4 py-2 text-sm font-black text-white shadow-brutal-sm"
        >
          登録
        </button>
        <button
          type="button"
          className="rounded-lg border-3 border-black bg-white px-4 py-2 text-sm font-black text-black shadow-brutal-sm"
          onClick={onCancel}
        >
          キャンセル
        </button>
      </div>
    </form>
  );
};
