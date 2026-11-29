import { useCallback, useEffect, useRef, useState } from "react";
import { readCache, writeCache } from "@/utils/cache";

/// 保存済みを先に返し、取得結果で置き換える (stale-while-revalidate)。
/// data: 保存も取得結果もまだ無いとき null。
/// loaded: サーバー取得に成功した。settled: 成功か失敗で取得が終わった。
export const useCachedResource = <T>(name: string, fetcher: () => Promise<T>) => {
  const [data, setData] = useState<T | null>(() => readCache<T>(name));
  const [loaded, setLoaded] = useState(false);
  const [settled, setSettled] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const reload = useCallback(async () => {
    try {
      const result = await fetcherRef.current();
      writeCache(name, result);
      setData(result);
      setLoaded(true);
    } finally {
      setSettled(true);
    }
  }, [name]);

  useEffect(() => {
    reload().catch((e) => console.error(`Failed to load ${name}`, e));
  }, [reload, name]);

  return { data, setData, loaded, settled, reload };
};
