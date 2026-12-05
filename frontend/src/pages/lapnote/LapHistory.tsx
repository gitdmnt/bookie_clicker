import { Icon } from "@/components/ui/Icon";
import { formatElapsed } from "./utils";
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";

const IconChevronDown = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    className="w-5 h-5"
  >
    <path
      d="M6 9l6 6 6-6"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const LapHistory = ({ states }: { states: { laps: Lap[] } }) => {
  const [isOpen, setIsOpen] = useState(true);

  if (states.laps.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className=""
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="state-layer w-full flex items-center justify-between mb-3 p-2 rounded-full text-ink focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-green"
      >
        <label className="text-sm font-bold text-ink uppercase tracking-wide cursor-pointer">
          <Icon name="clipboard-list" /> 履歴
        </label>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-ink bg-paper px-3 py-1 rounded-full border border-ink">
            {states.laps.length} laps
          </span>
          <motion.div
            animate={{ rotate: isOpen ? 0 : -90 }}
            transition={{ duration: 0.2 }}
          >
            <IconChevronDown />
          </motion.div>
        </div>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            {/* 白い 32px 角丸の箱にノートの罫のような細い線で 1 周ずつ区切って並べる */}
            <div className="rounded-[32px] border border-ink bg-paper px-5 py-2 max-h-[400px] overflow-y-auto">
              <div className="divide-y divide-rule">
                {states.laps.map((log, index) => (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.03, duration: 0.2 }}
                    className="py-3"
                  >
                    <div className="flex items-start justify-between gap-3 mb-1">
                      <span className="text-xs font-black text-ink uppercase tracking-wide">
                        Lap {index + 1}
                      </span>
                      <div className="text-xs font-bold text-ink-soft">
                        {formatElapsed(log.elapsedMs)}
                        {log.refPage && (
                          <span className="ml-2">
                            · p.{log.refPage}
                          </span>
                        )}
                      </div>
                    </div>
                    {log.note && (
                      <p className="text-sm font-medium text-ink mt-1">
                        {log.note}
                      </p>
                    )}
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
