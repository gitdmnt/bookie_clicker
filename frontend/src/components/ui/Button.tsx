import React from "react";
import { motion, HTMLMotionProps } from "framer-motion";
import { twMerge } from "tailwind-merge";

type Variant = "primary" | "secondary" | "danger" | "ghost";

interface ButtonProps extends Omit<HTMLMotionProps<"button">, "variant"> {
  variant?: Variant;
  size?: "sm" | "md";
}

// 書架のボタンと同じ作り。押せるものは丸い端で、盛り上げる縁や影を付けず、乗せたときと押したときは状態レイヤーで示す
const base =
  "state-layer inline-flex items-center justify-center rounded-full font-bold disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none";

const variants: Record<Variant, string> = {
  // 押すべき操作: 緑の薄い地に緑の線と字
  primary: "key-primary",
  // ほかの操作: 白の地に緑の線と字
  secondary: "key-secondary",
  // 取り消せない操作: 緑で誘わないよう、白の地に墨の線と字
  danger: "key-danger",
  // アイコンだけの操作など: 線も地もなく墨の字だけ
  ghost: "text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-green",
};

const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "min-h-9 px-4 text-sm",
  md: "min-h-11 px-6 text-base",
};

const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}) => {
  // CSS では同じ強さの指定は生成順で勝ち負けが決まるので、呼ぶ側の p-0 などが sizes の px-6 に負ける。重なる指定は呼ぶ側を残す
  const classes = twMerge(base, variants[variant], sizes[size], className);
  return (
    <motion.button className={classes} {...rest}>
      {children}
    </motion.button>
  );
};

export default Button;
