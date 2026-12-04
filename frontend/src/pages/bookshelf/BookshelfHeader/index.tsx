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
      <div className="flex flex-col gap-1">
        {/* M3 の検索バー。右端にバーコードスキャンのアイコンボタンを置く */}
        <div className="flex h-14 items-center rounded-full bg-m3-surface-container-high pr-1 focus-within:ring-2 focus-within:ring-m3-primary">
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => onSearchTermChange(event.target.value)}
            className="h-full flex-1 min-w-0 bg-transparent pl-6 pr-2 text-sm text-m3-on-surface placeholder:text-m3-on-surface-variant focus:outline-none"
            placeholder="ISBN・タイトル・著者・出版社・年で検索"
            aria-label="Search books"
          />
          <button
            onClick={() => setIsScannerOpen(true)}
            className="state-layer flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-m3-on-surface-variant"
            aria-label="Scan barcode"
            title="バーコードスキャン"
          >
            <Icon name="barcode-read" />
          </button>
        </div>
        <div className="px-6 text-xs tabular-nums text-m3-on-surface-variant">
          {filteredBooks} / {totalBooks} titles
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
