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

/** 書架の並べ方。added は API が返す追加した順のまま */
export type ShelfSort = "added" | "publisher" | "ndc";

// 出版社名は読みを持たないので、日本語の照合順に並べる。常用の漢字は JIS の読みの順に近くなる
const publisherOrder = new Intl.Collator("ja");

/**
 * 書架の本を並べ替える。値のない本（出版社が空、NDC の番号がない）は末尾にまとめ、
 * 同じ値の本どうしは追加した順を保つ。NDC は "007.6079" のような文字列で、辞書順がそのまま分類の順になる
 */
export const sortBooks = (books: Book[], sort: ShelfSort): Book[] => {
  if (sort === "added") return books;
  const keyOf = (book: Book) => (sort === "publisher" ? book.publisher?.trim() : book.ndc) || null;
  const compare = (a: string, b: string) =>
    sort === "publisher" ? publisherOrder.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
  return [...books].sort((a, b) => {
    const x = keyOf(a);
    const y = keyOf(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return compare(x, y);
  });
};
