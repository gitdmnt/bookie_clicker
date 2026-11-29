import React from "react";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "pink" | "highlight";
}

const Card: React.FC<CardProps> = ({
  children,
  className = "",
  variant = "default",
  ...rest
}) => {
  const variants = {
    default: "bg-white border-black shadow-brutal",
    pink: "bg-nb-pink-100 border-nb-pink-600 shadow-brutal-pink",
    highlight: "bg-nb-yellow border-black shadow-brutal-md",
  };

  return (
    <div
      className={`rounded-lg border-3 p-5 ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export default Card;
