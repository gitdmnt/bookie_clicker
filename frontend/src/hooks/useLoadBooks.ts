import { selectBooks } from "@/utils/api";
import { useCachedResource } from "./useCachedResource";

const useLoadBooks = () => {
  const { data, setData, loaded, reload } = useCachedResource("books", () =>
    selectBooks({ elementType: "book" }),
  );
  return { books: data ?? [], setBooks: setData, booksLoaded: loaded, loadBooks: reload };
};

export default useLoadBooks;
