/** ISBN のない本に backend が振る内部 ID の下限 (ISBN-13 は 10^13 未満なので衝突しない) */
const MANUAL_ID_MIN = 1_000_000_000_000_000;

/** ISBN のない本 (手入力で登録した本) か */
export const isManualBook = (book: Pick<Book, "isbn">): boolean =>
  book.isbn >= MANUAL_ID_MIN;

/** 手入力の入力値。著者はカンマか読点で区切る */
export interface ManualBookInput {
  title: string;
  authors: string;
  publisher: string;
  year: string;
  pageCount: string;
}

export const buildManualBook = (
  input: ManualBookInput,
): Omit<Book, "createdAt"> => ({
  isbn: 0,
  title: input.title.trim(),
  authors: input.authors
    .split(/[,、，]/)
    .map((a) => a.trim())
    .filter(Boolean),
  publisher: input.publisher.trim(),
  year: Number.parseInt(input.year, 10) || 0,
  pageCount: Number.parseInt(input.pageCount, 10) || 0,
  imageUrl: "",
});

/** タイトルと著者が同じ本 (ISBN のない本の緩い重複判定) */
export const findSameManualBook = (
  books: Book[],
  candidate: Pick<Book, "title" | "authors">,
): Book | undefined =>
  books.find(
    (b) =>
      isManualBook(b) &&
      b.title === candidate.title &&
      (b.authors ?? []).join("\n") === candidate.authors.join("\n"),
  );
