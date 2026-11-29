import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../../components/ui/Modal";
import Button from "../../../../components/ui/Button";
import { createDetector, isBookBarcode } from "./barcode";

export default function BarcodeScanner({ onClose, onScanSuccess }: {
  onClose: () => void;
  onScanSuccess: (isbn: string) => void;
}) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const successRef = useRef(onScanSuccess);
  successRef.current = onScanSuccess;
  const [error, setError] = useState("");

  useEffect(() => {
    if (!video) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      stream = undefined;
      if (video) video.srcObject = null;
    };
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        const detector = await createDetector();
        if (cancelled) return;
        const acquired = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (cancelled) {
          acquired.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = acquired;
        if (!video) throw new Error("unsupported");
        video.srcObject = stream;
        const scan = async () => {
          try {
            const results = await detector.detect(video);
            if (cancelled) return;
            const found = results.find(({ rawValue }) => isBookBarcode(rawValue));
            if (found) {
              stop();
              successRef.current(found.rawValue);
              return;
            }
          } catch {
            if (cancelled) return;
          }
          if (!cancelled) timer = setTimeout(scan, 150);
        };
        void scan();
      } catch (err) {
        if (cancelled) return;
        stop();
        const name = err instanceof Error ? err.name : "";
        setError(name === "NotAllowedError" || name === "SecurityError"
          ? "カメラの使用が許可されていません。"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "カメラが見つかりません。"
            : "カメラを使用できません。対応ブラウザと接続を確認してください。");
      }
    };
    void start();
    return () => { cancelled = true; stop(); };
  }, [video]);

  return (
    <Modal isOpen onClose={onClose}>
      <div className="p-4 space-y-3">
        <h2 className="text-lg font-black">バーコードスキャン</h2>
        <video ref={setVideo} autoPlay playsInline muted className="w-full aspect-video rounded-lg bg-black object-cover" />
        {error && <p role="alert" className="text-sm">{error}</p>}
        <Button onClick={onClose} variant="secondary">閉じる</Button>
      </div>
    </Modal>
  );
}
