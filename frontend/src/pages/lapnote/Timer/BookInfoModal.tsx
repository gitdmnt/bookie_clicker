import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";
import { Modal } from "@/components/ui/Modal";

export const BookInfoModal = ({
  book,
  isOpen,
  onClose,
}: {
  book: Book | null;
  isOpen: boolean;
  onClose: () => void;
}) => (
  <Modal isOpen={isOpen} onClose={onClose}>
    <div className="p-6">
      <div className="flex items-start gap-4 mb-6">
        <BookCover
          src={book?.imageUrl}
          title={book?.title}
          className="w-24 h-36 shrink-0 object-cover rounded border-3 border-black shadow-brutal text-3xl"
        />
        <div className="flex-1">
          <h2 className="text-xl font-black text-black mb-2 leading-tight">
            {book?.title}
          </h2>
          <div className="space-y-1 text-sm font-semibold text-gray-700">
            <p>
              <Icon name="memo" /> {(book?.authors ?? []).join(", ")}
            </p>
            <p>
              <Icon name="building" /> {book?.publisher}
            </p>
            <p>
              <Icon name="calendar" /> {book?.year ?? "年不明"}
            </p>
            <p>
              <Icon name="document" /> {book?.pageCount} ページ
            </p>
          </div>
        </div>
      </div>
      <button
        onClick={onClose}
        className="w-full py-2.5 rounded-lg border-3 border-black bg-nb-pink-500 text-white font-bold shadow-brutal hover:bg-nb-pink-600 active:shadow-brutal-sm active:translate-x-[2px] active:translate-y-[2px] transition-all"
      >
        閉じる
      </button>
    </div>
  </Modal>
);
