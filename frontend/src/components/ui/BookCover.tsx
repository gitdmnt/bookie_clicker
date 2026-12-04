import { useState } from "react";

/** 表紙画像。URL が空、または読み込みに失敗したら、白い紙にタイトルの頭文字を薄い墨で書いた表紙を出す。 */
export const BookCover = ({
  src,
  title,
  className,
  loading,
}: {
  src?: string;
  title?: string;
  className: string;
  loading?: "lazy" | "eager";
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div
        role="img"
        aria-label={title}
        className={`${className} flex items-center justify-center bg-paper font-bold text-ink-soft`}
      >
        {Array.from(title ?? "")[0] ?? ""}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={title}
      className={className}
      loading={loading}
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
};
