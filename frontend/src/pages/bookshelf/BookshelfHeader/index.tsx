import { Icon } from "@/components/ui/Icon";
import { useState } from "react";
import BarcodeScanner from "./BarcodeScanner";
import { useHistoryOverlay } from "@/hooks/useHistoryState";
import type { ShelfSort } from "@/utils/book";

const sorts: { value: ShelfSort; label: string }[] = [
  { value: "added", label: "追加順" },
  { value: "publisher", label: "出版社" },
  { value: "ndc", label: "NDC" },
];

export const BookshelfHeader = ({
  totalBooks,
  filteredBooks,
  sort,
  onSortChange,
  searchTerm,
  onSearchTermChange,
  onBarcodeScanned,
}: {
  totalBooks: number;
  filteredBooks: number;
  sort: ShelfSort;
  onSortChange: (value: ShelfSort) => void;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  onBarcodeScanned: (isbn: string) => void;
}) => {
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  useHistoryOverlay("barcodeScanner", isScannerOpen, () => setIsScannerOpen(true), () => setIsScannerOpen(false));

  const handleScanSuccess = (isbn: string) => {
    setIsScannerOpen(false);
    onBarcodeScanned(isbn);
  };

  return (
    <>
      {/* 上の検索欄。方眼の紙の上に白い角丸の欄を墨の 1px の線で囲んで置く。中身の幅と位置は下の書架に揃える */}
      <div className="px-4 py-3 md:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-1">
          <div className="flex h-14 items-center rounded-full border border-ink bg-paper pr-1 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-green">
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              className="search-clear h-full flex-1 min-w-0 bg-transparent pl-5 pr-1 text-[13px] text-ink md:text-sm placeholder:text-ink-soft focus:outline-none"
              placeholder="ISBN・タイトル・著者・出版社・年で検索"
              aria-label="Search books"
            />
            <button
              onClick={() => setIsScannerOpen(true)}
              className="state-layer flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-green"
              aria-label="Scan barcode"
              title="バーコードスキャン"
            >
              <Icon name="barcode-read" />
            </button>
          </div>
          {/* 件数の行。左に件数、右に並べ方のタブ。選んだタブだけ緑の薄い地と緑の字にする */}
          <div className="flex items-center justify-between gap-2 px-5 text-xs font-bold">
            <span className="tabular-nums text-ink">
              {filteredBooks} / {totalBooks} titles
            </span>
            <div role="tablist" aria-label="並べ方" className="-mr-3 flex">
              {sorts.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={sort === value}
                  onClick={() => onSortChange(value)}
                  className={`state-layer h-7 rounded-full px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green ${
                    sort === value ? "bg-green-tint text-green" : "text-ink-soft"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isScannerOpen && (
        <BarcodeScanner
          onClose={() => setIsScannerOpen(false)}
          onScanSuccess={handleScanSuccess}
        />
      )}
    </>
  );
};
