import { motion } from "framer-motion";

// 動いている間は緑の字と塗った丸、止まっている間は薄い墨の字と白抜きの丸。色のほかに丸の塗りで見分ける
export const StateDot = ({ isRunning }: { isRunning: boolean }) => (
  <motion.span
    className={`inline-flex items-center gap-2 text-sm font-bold ${
      isRunning ? "text-green" : "text-ink-soft"
    }`}
    initial={{ scale: 0.9 }}
    animate={{ scale: 1 }}
    transition={{ duration: 0.2 }}
  >
    <motion.span
      className={`w-3 h-3 rounded-full ${
        isRunning ? "bg-green border-green" : "bg-paper border-ink-soft"
      } inline-block border`}
      animate={isRunning ? { scale: [1, 1.2, 1] } : { scale: 1 }}
      transition={{ repeat: isRunning ? Infinity : 0, duration: 1.5 }}
      aria-hidden="true"
    />
    {isRunning ? "Running" : "Paused"}
  </motion.span>
);
