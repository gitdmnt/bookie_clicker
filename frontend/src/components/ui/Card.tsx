import React from "react";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "highlight";
}

// 書架のカードと同じ、白い 32px 角丸の箱を墨の 1px の線で囲む。強調する箱は地を緑の薄い色にする
const variants = {
  default: "bg-paper",
  highlight: "bg-green-tint",
};

const Card: React.FC<CardProps> = ({
  children,
  className = "",
  variant = "default",
  ...rest
}) => (
  <div
    className={`rounded-[32px] border border-ink p-5 text-ink ${variants[variant]} ${className}`}
    {...rest}
  >
    {children}
  </div>
);

export default Card;
