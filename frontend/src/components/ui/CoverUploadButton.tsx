import { useRef, useState } from "react";

import { uploadBookCover } from "@/utils/api";
import { apiErrorMessage, COVER_MAX_BYTES, COVER_TYPES } from "@/utils/api-web";

/** 表紙が未登録の本に画像ファイルを選んで登録する。登録できたら新しい表紙の URL を渡す。 */
export const CoverUploadButton = ({
  isbn,
  onUploaded,
  className,
}: {
  isbn: number;
  onUploaded: (imageUrl: string) => void;
  className: string;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!COVER_TYPES.includes(file.type)) {
      setError("JPEG、PNG、WebP の画像を選んでください");
      return;
    }
    if (file.size > COVER_MAX_BYTES) {
      setError("画像は 2MB 以下にしてください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onUploaded(await uploadBookCover(isbn, file));
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full" onClick={(e) => e.stopPropagation()}>
      <input
        ref={input}
        type="file"
        accept={COVER_TYPES.join(",")}
        className="hidden"
        aria-label="表紙画像のファイル"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={busy}
        className={className}
        onClick={() => input.current?.click()}
      >
        {busy ? "登録中..." : "表紙を登録"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs font-bold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
};
