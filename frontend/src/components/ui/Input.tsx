import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

// 書架の手入力の欄と同じ。白い地を薄い墨の 1px の線で囲み、入力中は線を緑にする。1 行の欄は丸い端、複数行の欄は 24px の角丸
const field =
  "border border-ink-soft bg-paper px-4 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:border-green focus:ring-1 focus:ring-inset focus:ring-green";

export const Input: React.FC<InputProps> = ({
  label,
  className = "",
  ...rest
}) => {
  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label className="text-xs font-medium text-ink-soft">
          {label}
        </label>
      )}
      <input
        className={`h-12 rounded-full ${field} ${className}`}
        {...rest}
      />
    </div>
  );
};

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, className = "", ...rest }, ref) => {
    return (
      <div className="flex flex-col gap-2">
        {label && (
          <label className="text-xs font-medium text-ink-soft">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          className={`rounded-3xl py-3 resize-none ${field} ${className}`}
          {...rest}
        />
      </div>
    );
  }
);
