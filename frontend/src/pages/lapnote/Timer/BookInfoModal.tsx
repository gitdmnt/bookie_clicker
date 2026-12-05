import { Icon } from "@/components/ui/Icon";
import { BookCover } from "@/components/ui/BookCover";
import { CoverUploadButton } from "@/components/ui/CoverUploadButton";
import { Modal } from "@/components/ui/Modal";
import { useState } from "react";

export const BookInfoModal = ({
  book,
  isOpen,
  onClose,
}: {
  book: Book | null;
  isOpen: boolean;
  onClose: () => void;
}) => {
  // 登録直後の表紙。親の book は再取得されるまで古いままなので、ここで覆う
  const [uploaded, setUploaded] = useState<{ isbn: number; url: string }>();
  const imageUrl =
    book && uploaded?.isbn === book.isbn ? uploaded.url : book?.imageUrl;
  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="p-6">
        <div className="flex items-start gap-4 mb-6">
          <BookCover
            src={imageUrl}
            title={book?.title}
            className="w-24 h-36 shrink-0 object-cover rounded-lg border border-ink text-3xl"
          />
          <div className="flex-1">
            <h2 className="text-xl font-black text-ink mb-2 leading-tight">
              {book?.title}
            </h2>
            <div className="space-y-1 text-sm font-semibold text-ink-soft">
              <p>
                <Icon name="memo" /> {(book?.authors ?? []).join(", ")}
              </p>
              <p>
                <Icon name="building" /> {book?.publisher}
              </p>
              <p>
                <Icon name="calendar" /> {book?.year ?? "出版年不明"}
              </p>
              <p>
                <Icon name="document" /> {book?.pageCount} ページ
              </p>
            </div>
          </div>
        </div>
        {book && !imageUrl && (
          <div className="mb-3">
            <CoverUploadButton
              isbn={book.isbn}
              onUploaded={(url) => setUploaded({ isbn: book.isbn, url })}
              className="state-layer key-secondary h-11 w-full rounded-full text-sm font-bold disabled:opacity-40"
            />
          </div>
        )}
        <button
          onClick={onClose}
          className="state-layer key-primary h-11 w-full rounded-full text-base font-bold"
        >
          閉じる
        </button>
      </div>
    </Modal>
  );
};
