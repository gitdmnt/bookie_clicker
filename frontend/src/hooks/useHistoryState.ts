import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SetStateAction } from "react";

type AppHistory = { page: number; overlays: string[] };

function readHistory(): AppHistory | undefined {
  const value = window.history.state?.bookie;
  return value && Number.isInteger(value.page) && value.page >= 0 && value.page <= 4 && Array.isArray(value.overlays)
    ? value : undefined;
}

function writeHistory(value: AppHistory, replace = false) {
  const state = { ...window.history.state, bookie: value };
  if (replace) window.history.replaceState(state, "");
  else window.history.pushState(state, "");
}

export function useHistoryPage() {
  const [page, setPageState] = useState(() => readHistory()?.page ?? 1);
  const pageRef = useRef(page);
  useLayoutEffect(() => {
    writeHistory({ page: pageRef.current, overlays: [] }, true);
    const onPop = () => {
      const next = readHistory();
      if (next) {
        pageRef.current = next.page;
        setPageState(next.page);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const setPage = (value: SetStateAction<number>) => {
    const next = typeof value === "function" ? value(pageRef.current) : value;
    if (next === pageRef.current) return;
    pageRef.current = next;
    writeHistory({ page: next, overlays: [] });
    setPageState(next);
  };
  return [page, setPage] as const;
}

export function useHistoryOverlay(id: string, isOpen: boolean, onOpen: () => void, onClose: () => void) {
  const callbacks = useRef({ onOpen, onClose });
  callbacks.current = { onOpen, onClose };
  const openRef = useRef(isOpen);
  openRef.current = isOpen;
  const navigating = useRef(false);

  useEffect(() => {
    const sync = () => {
      const state = readHistory();
      if (!state) return;
      const shouldOpen = state.overlays.includes(id);
      if (shouldOpen !== openRef.current) {
        navigating.current = true;
        if (shouldOpen) callbacks.current.onOpen();
        else callbacks.current.onClose();
      }
    };
    window.addEventListener("popstate", sync);
    sync();
    return () => window.removeEventListener("popstate", sync);
  }, [id]);

  useEffect(() => {
    if (navigating.current) {
      navigating.current = false;
      return;
    }
    const state = readHistory();
    if (!state) return;
    const index = state.overlays.indexOf(id);
    if (isOpen && index === -1) writeHistory({ ...state, overlays: [...state.overlays, id] });
    else if (!isOpen && index === state.overlays.length - 1 && index !== -1) window.history.back();
  }, [id, isOpen]);
}
