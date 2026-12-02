import {
  startTimer,
  stopTimer,
  resetTimer,
  getTimer,
  getTimerLaps,
  timerLap,
  onTimerTick,
  saveTimerSession,
  apiErrorMessage,
} from "@/utils/api";
import {
  computeFirstPage,
  computeLastPage,
} from "@/utils/stats-helpers";
import { useEffect, useRef, useState } from "react";


export const useLapnoteTimer = () => {
  // Timer states
  const [isRunning, setIsRunning] = useState(false);
  const [timerError, setTimerError] = useState<string | null>(null);
  const [time, setTime] = useState<StopwatchTime>({
    h: 0,
    m: 0,
    s: 0,
  });

  // Lap note states
  const [laps, setLaps] = useState<Lap[]>([]);
  const [note, setNote] = useState("");
  const [refPage, setRefPage] = useState(1);

  // ref to textarea
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // reading log states
  const [firstPage, setFirstPage] = useState(1);
  const [isFPUpdatedByUser, setIsFPUpdatedByUser] = useState(false);
  const [lastPage, setLastPage] = useState(1);
  const [isLPUpdatedByUser, setIsLPUpdatedByUser] = useState(false);
  const [rating, setRating] = useState(5);

  // helpers to refresh time and lap notes
  const refreshTime = async () => {
    try {
      const curr = await getTimer();
      setTime({ h: curr.h, m: curr.m, s: curr.s });
    } catch (error) {
      console.error("timer_get failed", error);
    }
  };

  const refreshLapnoteLogs = async () => {
    try {
      const res = await getTimerLaps();
      setLaps(res);
      setNote("");
      // 前回のLapのページ番号を次のデフォルト値として設定
      if (res.length > 0) {
        const lastLap = res[res.length - 1];
        if (lastLap.refPage) {
          setRefPage(lastLap.refPage);
        }
      }
      textareaRef.current?.focus();
    } catch (error) {
      console.error("timer_get_laps failed", error);
    }
  };

  // Handlers to Start / Stop / Lap / Reset
  // 表示は押した直後に切り替え、API の応答は待たない。失敗したら元に戻す。
  // API は押した順に呼ぶ。開始の応答前に停止を押しても、開始が済んでから止める。
  const timerOps = useRef<Promise<void>>(Promise.resolve());
  const inOrder = (op: () => Promise<void>) => {
    const next = timerOps.current.catch(() => {}).then(op);
    timerOps.current = next;
    return next;
  };

  const handleStart = async () => {
    setIsRunning(true);
    setTimerError(null);
    textareaRef.current?.focus();
    try {
      await inOrder(startTimer);
    } catch (error) {
      console.error("timer_start failed", error);
      setIsRunning(false);
      setTimerError(`タイマーを開始できませんでした: ${apiErrorMessage(error)}`);
    } finally {
      await refreshTime();
    }
  };

  const handleLap = async () => {
    try {
      await timerLap(note, refPage);
      await refreshLapnoteLogs();

      if (!isFPUpdatedByUser) {
        const smallestPage = computeFirstPage(laps, refPage);
        setFirstPage(smallestPage);
      }
      if (!isLPUpdatedByUser) {
        const largestPage = computeLastPage(laps, refPage);
        setLastPage(largestPage);
      }
    } catch (error) {
      console.error("timer_lap failed", error);
    }
  };

  const handleStop = async () => {
    setIsRunning(false);
    setTimerError(null);
    try {
      await inOrder(stopTimer);
    } catch (error) {
      console.error("timer_stop failed", error);
      setIsRunning(true);
      setTimerError(`タイマーを止められませんでした: ${apiErrorMessage(error)}`);
    } finally {
      await refreshTime();
    }
  };

  const handleReset = async () => {
    setIsRunning(false);
    setTime({ h: 0, m: 0, s: 0 });
    setLaps([]);
    try {
      await inOrder(resetTimer);
    } catch (error) {
      console.error("timer_reset failed", error);
    } finally {
      // 失敗していても、保存済みの時間とラップを読み直す
      await refreshTime();
      await refreshLapnoteLogs();
    }
  };

  // Handlers to Save Lap Note
  const handleFirstPageChange = (value: number) => {
    setFirstPage(value);
    setIsFPUpdatedByUser(true);
  };
  const handleLastPageChange = (value: number) => {
    setLastPage(value);
    setIsLPUpdatedByUser(true);
  };

  const handleSave = async (
    book: Book | null,
    firstPage: number,
    lastPage: number,
    rating: number,
  ) => {
    if (!book) return;

    try {
      await saveTimerSession(book.isbn, firstPage, lastPage, rating, laps);
    } catch (error) {
      console.error("Failed to save timer session", error);
    }
  };

  // Event listener
  useEffect(() => {
    let unlisten: (() => Promise<void> | void) | null = null;
    (async () => {
      try {
        unlisten = await onTimerTick((payload) => {
          setTime({ h: payload.h, m: payload.m, s: payload.s });
          setIsRunning(payload.isRunning);
        });
      } catch (e) {
        console.error("onTimerTick registration failed", e);
      }
    })();
    return () => {
      void unlisten?.();
    };
  }, []);

  useEffect(() => {
    void refreshTime();
    void refreshLapnoteLogs();
  }, []);

  const timerStates = {
    isRunning,
    time,
    error: timerError,
  };
  const timerHandlers = {
    handleStart,
    handleLap,
    handleStop,
    handleReset,
  };

  const lapStates = {
    laps,
    note,
    refPage,
  };
  const lapHandlers = {
    setNote,
    setRefPage,
  };

  const textareaEl = textareaRef;

  const saveStates = {
    firstPage,
    lastPage,
    rating,
  };
  const saveHandlers = {
    handleFirstPageChange,
    handleLastPageChange,
    setRating,
    handleSave,
  };

  return {
    // states
    timerStates,
    lapStates,
    saveStates,

    // handlers
    timerHandlers,
    lapHandlers,
    saveHandlers,

    // refs
    textareaEl,
  };
};

