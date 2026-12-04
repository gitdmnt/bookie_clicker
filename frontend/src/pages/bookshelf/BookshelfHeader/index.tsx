import { Icon } from "@/components/ui/Icon";
import { useState } from "react";
import BarcodeScanner from "./BarcodeScanner";
import { useHistoryOverlay } from "@/hooks/useHistoryState";

export const BookshelfHeader = ({
  totalBooks,
  filteredBooks,
  searchTerm,
  onSearchTermChange,
  onBarcodeScanned,
}: {
  totalBooks: number;
  filteredBooks: number;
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
      {/* 書架の天板。画面の上と左右の端（パソコンでは左のメニュー）まで張り、メニューや棚板と同じ木と縁の線で作る。
          検索欄はその板に彫った溝として白く抜く。中身の幅と位置は下の書架に揃える */}
      <div className="wood border-b border-wood-edge px-4 py-3 shadow-[0_3px_3px_-1px_rgba(60,35,10,0.28)] md:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-1">
          <div className="flex h-14 items-center rounded-full border border-wood-edge bg-paper pr-1 shadow-[inset_0_2px_3px_rgba(60,35,10,0.35)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-green">
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              className="search-clear h-full flex-1 min-w-0 bg-transparent pl-6 pr-2 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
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
          <div className="px-6 text-xs font-bold tabular-nums text-ink">
            {filteredBooks} / {totalBooks} titles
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
