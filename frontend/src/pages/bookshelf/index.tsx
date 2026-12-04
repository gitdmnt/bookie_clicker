import { Icon } from "@/components/ui/Icon";
import { useEffect, useMemo, useState } from "react";

import useLoadBooks from "@/hooks/useLoadBooks";
import { BookshelfGrid } from "./BookshelfGrid";
import { BookshelfHeader } from "./BookshelfHeader";
import { EmptyState } from "./EmptyState";
import { searchBooksByISBN, addBook } from "@/utils/api";
import { parseIsbn } from "@/utils/isbn";
import { ManualBookForm } from "./ManualBookForm";
import {
  buildManualBook,
  findSameManualBook,
  sortBooks,
  type ManualBookInput,
  type ShelfSort,
} from "@/utils/book";
import { readCache, writeCache } from "@/utils/cache";
import { filterBooks } from "@/utils/stats-helpers";

type BookListResult =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "results"; books: Book[] }
  | { status: "no-results"; message: string }
  | { status: "error"; message: string };

// 方眼の上に出す知らせは、白い角丸の札に書き、墨の 1px の線で囲む
const slip = "w-fit rounded-full border border-ink bg-paper px-4 py-2 text-sm font-medium text-ink";

const isIsbnLike = (term: string) => {
  try {
    return typeof parseIsbn(term) === "number";
  } catch {
    return true;
  }
};

export const Bookshelf = ({
  book,
  setBook,
  setPage,
}: {
  book: Book | null;
  setBook: React.Dispatch<React.SetStateAction<Book | null>>;
  setPage: React.Dispatch<React.SetStateAction<number>>;
}) => {
  const { books, setBooks, booksLoaded, loadBooks } = useLoadBooks();

  // サーバーの一覧に無い本の選択は解除する
  useEffect(() => {
    if (booksLoaded && book && !books.some((b) => b.isbn === book.isbn)) {
      setBook(null);
    }
  }, [booksLoaded, books, book, setBook]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isbnResult, setIsbnResult] = useState<BookListResult>({
    status: "idle",
  });
  const [addError, setAddError] = useState(false);

  useEffect(() => setAddError(false), [searchTerm]);

  const [isManualOpen, setIsManualOpen] = useState(false);

  // 並べ方は選んだ本と同じく、ページを離れても再読み込みしても保つ
  const [sort, setSort] = useState<ShelfSort>(() => readCache<ShelfSort>("shelfSort") ?? "added");
  useEffect(() => writeCache("shelfSort", sort), [sort]);

  const filteredBooks = useMemo(
    () => sortBooks(filterBooks(books, searchTerm), sort),
    [books, searchTerm, sort],
  );

  // 本棚に無いときの検索 (ISBN は NDL と自前の書誌マスタ、それ以外は自前の書誌マスタ)
  useEffect(() => {
    const term = searchTerm.trim();
    if (!term || filteredBooks.length > 0) {
      setIsbnResult({ status: "idle" });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const isIsbn = typeof (await parseIsbn(term)) === "number";
      if (cancelled) return;
      setIsbnResult({ status: "loading" });
      try {
        const results = await searchBooksByISBN(term);
        if (cancelled) return;
        setIsbnResult(
          results.length === 0
            ? {
                status: "no-results",
                message: isIsbn
                  ? "NDLで該当する書籍が見つかりませんでした"
                  : "該当する書籍が見つかりませんでした",
              }
            : { status: "results", books: results },
        );
      } catch (error) {
        if (cancelled) return;
        setIsbnResult({
          status: "error",
          message: "検索中にエラーが発生しました",
        });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, filteredBooks.length]);

  const handleAddBook = async (newBook: Book) => {
    setAddError(false);
    // 重複チェック
    const existingBook = books.find((b) => b.isbn === newBook.isbn);
    if (existingBook) {
      setBook(existingBook);
      setSearchTerm("");
      setIsbnResult({ status: "idle" });
      return;
    }

    try {
      const added = await addBook(newBook);
      setBooks((current) => [...(current ?? []), added]);
      setBook(added);
      setSearchTerm("");
      setIsbnResult({ status: "idle" });
      void loadBooks().catch((error) => console.error("Failed to load books:", error));
    } catch (error) {
      console.error("Failed to add book:", error);
      setAddError(true);
    }
  };

  const handleManualSubmit = async (input: ManualBookInput) => {
    const draft = buildManualBook(input);
    // ISBN がないのでタイトルと著者で緩く重複を判定し、あれば既存の本を選ぶ
    const same = findSameManualBook(books, draft);
    try {
      const target = same ?? (await addBook(draft));
      if (!same) await loadBooks();
      setBook(target);
      setIsManualOpen(false);
      setSearchTerm("");
      setIsbnResult({ status: "idle" });
    } catch (error) {
      console.error("Failed to add book:", error);
    }
  };

  const handleBarcodeScanned = async (isbn: string) => {
    // バーコードスキャン成功時にISBN検索を実行
    setSearchTerm(isbn);
  };

  useEffect(() => {
    if (filteredBooks.length === 0) {
      // 一覧の取得前は、復元した選択を消さない
      if (booksLoaded || books.length > 0) setBook(null);
      return;
    }
    const isSelectedStillVisible = filteredBooks.some(
      (book) => book.isbn === book?.isbn,
    );
    if (!book || !isSelectedStillVisible) {
      setBook(filteredBooks[0]);
    }
  }, [filteredBooks, book]);

  return (
    // 地は方眼の紙。検索欄、カード、本はこの上に置く
    <main className="grid-paper min-h-screen">
      <BookshelfHeader
        totalBooks={books.length}
        filteredBooks={filteredBooks.length}
        sort={sort}
        onSortChange={setSort}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        onBarcodeScanned={handleBarcodeScanned}
      />
      <div className="mx-auto box-content max-w-6xl space-y-3 px-4 pb-4 pt-3 md:px-6 md:pb-6">
        {isManualOpen ? (
          <ManualBookForm
            initialTitle={isIsbnLike(searchTerm) ? "" : searchTerm}
            onSubmit={handleManualSubmit}
            onCancel={() => setIsManualOpen(false)}
          />
        ) : (
          <>
            {filteredBooks.length > 0 ? (
              <BookshelfGrid
                books={filteredBooks}
                selectedBook={book}
                onSelect={(book: Book) => setBook(book)}
                setPage={setPage}
                onCoverUploaded={async (target, imageUrl) => {
                  setBook({ ...target, imageUrl });
                  await loadBooks();
                }}
              />
            ) : isbnResult.status === "loading" ? (
              <div className="flex justify-center items-center h-80">
                <div className={slip}>
                  <Icon name="books" /> 検索中...
                </div>
              </div>
            ) : isbnResult.status === "results" &&
              isbnResult.books.length > 0 ? (
              <div className="space-y-4">
                <h2 className={slip}>検索結果</h2>
                <BookshelfGrid
                  books={isbnResult.books}
                  selectedBook={null}
                  onSelect={handleAddBook}
                  setPage={setPage}
                  isAddMode={true}
                />
                {addError && (
                  <p role="alert" className={slip}>
                    本の追加中にエラーが発生しました
                  </p>
                )}
              </div>
            ) : searchTerm.trim() ? (
              <p className={slip}>
                {isbnResult.status === "error" ||
                isbnResult.status === "no-results"
                  ? isbnResult.message
                  : "本が見つかりません"}
              </p>
            ) : (
              <EmptyState onAction={loadBooks} />
            )}
            {searchTerm.trim() && isbnResult.status !== "loading" && (
              <button
                type="button"
                className="state-layer key-primary h-10 w-full rounded-full px-6 text-sm font-bold"
                onClick={() => setIsManualOpen(true)}
              >
                この本がない場合は手入力で登録
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
};
