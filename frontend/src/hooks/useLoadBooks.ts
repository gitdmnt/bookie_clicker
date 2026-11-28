import { selectBooks } from "@/utils/api";
import { useCachedResource } from "./useCachedResource";

const useLoadBooks = () => {
  const { data, loaded, reload } = useCachedResource("books", () =>
    selectBooks({ elementType: "book" }),
  );
  return { books: data ?? [], booksLoaded: loaded, loadBooks: reload };
};

export default useLoadBooks;
