import { Icon } from "@/components/ui/Icon";
import wood from "@/assets/wood.svg";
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
      {/* 書架の天板。棚板と同じ木で作り、検索欄はその板に彫った溝として白く抜く */}
      <div
        className="flex flex-col gap-1 border border-wood-edge p-2 shadow-[0_3px_3px_-1px_rgba(60,35,10,0.28)]"
        style={{ backgroundImage: `url("${wood}")` }}
      >
        <div className="flex h-14 items-center rounded-full border border-wood-edge bg-m3-surface pr-1 shadow-[inset_0_2px_3px_rgba(60,35,10,0.35)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-m3-primary-container">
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
            className="state-layer flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl text-m3-on-surface"
            aria-label="Scan barcode"
            title="バーコードスキャン"
          >
            <Icon name="barcode-read" />
          </button>
        </div>
        <div className="px-6 text-xs font-bold tabular-nums text-wood-ink">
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
