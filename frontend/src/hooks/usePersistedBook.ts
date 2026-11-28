import { useEffect, useState } from "react";
import { invalidateCache, readCache, writeCache } from "@/utils/cache";

/// 選択中の本。再読み込み後も復元する (一覧にあるかの確認は本棚が行う)。
export const usePersistedBook = () => {
  const state = useState<Book | null>(() => readCache<Book>("selectedBook"));
  const book = state[0];
  useEffect(() => {
    if (book) writeCache("selectedBook", book);
    else invalidateCache("selectedBook");
  }, [book]);
  return state;
};
