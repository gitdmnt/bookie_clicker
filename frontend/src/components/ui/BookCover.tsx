import { useState } from "react";

/** 表紙画像。URL が空、または読み込みに失敗したらタイトルの頭文字を出す。 */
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
        className={`${className} flex items-center justify-center bg-gray-100 font-black text-gray-500`}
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
