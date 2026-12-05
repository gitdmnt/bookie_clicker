import { Icon } from "@/components/ui/Icon";
import { Timer } from "./Timer";
import { LapnoteForm } from "./LapnoteForm";
import { LapHistory } from "./LapHistory";
import { useLapnoteTimer } from "@/hooks/useLapnoteTimer";
import { SaveForm } from "./SaveForm";
import { AnimatePresence } from "framer-motion";
import { useState } from "react";
import { useHistoryOverlay } from "@/hooks/useHistoryState";

export const Lapnote = ({ book }: { book: Book | null }) => {
  const lapnoteTimer = useLapnoteTimer();
  const [isFormOpen, setIsFormOpen] = useState(false);
  useHistoryOverlay("lapForm", isFormOpen, () => setIsFormOpen(true), () => setIsFormOpen(false));

  const handleLapWithClose = () => {
    lapnoteTimer.timerHandlers.handleLap();
    setIsFormOpen(false);
  };

  return (
    <main className=" p-6">
      {book ? (
        <div className="max-w-3xl mx-auto flex flex-col gap-6">
          <Timer
            states={lapnoteTimer.timerStates}
            laps={lapnoteTimer.lapStates.laps}
            book={book}
            handlers={lapnoteTimer.timerHandlers}
            onOpenForm={() => setIsFormOpen(true)}
            isFormOpen={isFormOpen}
          />
          <AnimatePresence>
            {isFormOpen && (
              <LapnoteForm
                states={lapnoteTimer.lapStates}
                textareaRef={lapnoteTimer.textareaEl}
                handlers={{
                  ...lapnoteTimer.lapHandlers,
                  handleLap: handleLapWithClose,
                }}
                onClose={() => setIsFormOpen(false)}
                book={book}
              />
            )}
          </AnimatePresence>
          <LapHistory states={lapnoteTimer.lapStates} />
          <SaveForm
            states={lapnoteTimer.saveStates}
            handlers={{
              ...lapnoteTimer.saveHandlers,
              handleReset: lapnoteTimer.timerHandlers.handleReset,
            }}
            book={book}
          />
        </div>
      ) : (
        <div className="mt-20 text-center">
          {/* 方眼の上の知らせなので、書架の空の表示と同じ白い角丸の箱に書く */}
          <div className="inline-block rounded-[32px] border border-ink bg-paper px-6 py-8">
            <p className="text-xl font-black text-ink">
              <Icon name="books" /> 本棚から本を選んで
              <br />
              ラップノートを始めましょう！
            </p>
          </div>
        </div>
      )}
    </main>
  );
};
