import { useState, useRef } from "react";

interface RangeSliderProps {
  min: number;
  max: number;
  valueStart: number;
  valueEnd: number;
  onChangeStart: (value: number) => void;
  onChangeEnd: (value: number) => void;
}

interface SingleSliderProps {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

// 書架の部品と同じ線と色。溝は白い地を墨の 1px の線で囲み、選んだ範囲は緑の薄い地に緑の線、つまみは今のページの印と同じ緑の円
const track = "absolute inset-0 rounded-full border border-ink bg-paper";
const range = "absolute top-0 h-3 rounded-full border border-green bg-green-tint pointer-events-none";
const thumb =
  "state-layer absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-green text-paper cursor-grab active:cursor-grabbing z-10";

// つまみ（w-6 の円）が溝の端からはみ出さないよう、つまみの中心は溝の両端から半径ぶん内側だけを動く
const THUMB_PX = 24;
const centerAt = (ratio: number) =>
  `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${ratio})`;

// 押した位置を、つまみの中心が動く範囲の中の割合 (0 から 1) にする
const ratioAt = (clientX: number, rect: DOMRect) =>
  Math.max(
    0,
    Math.min(1, (clientX - rect.left - THUMB_PX / 2) / (rect.width - THUMB_PX))
  );

export const SingleSlider = ({
  min,
  max,
  value,
  onChange,
}: SingleSliderProps) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const getValueFromPosition = (clientX: number): number => {
    if (!trackRef.current) return min;
    const ratio = ratioAt(clientX, trackRef.current.getBoundingClientRect());
    return Math.round(min + ratio * (max - min));
  };

  // pointer events はマウスとタッチの両方で届く。押した要素が指を離すまで受け続ける
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onChange(getValueFromPosition(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      onChange(getValueFromPosition(e.clientX));
    }
  };

  const ratio = (value - min) / (max - min);

  return (
    <div
      className="relative h-3 cursor-pointer touch-none"
      ref={trackRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
    >
      {/* Background track */}
      <div className={track} />

      {/* Active range */}
      <div
        className={range}
        style={{
          width: centerAt(ratio),
        }}
      />

      {/* Thumb */}
      <div
        className={thumb}
        style={{
          left: centerAt(ratio),
          transform: `translate(-50%, -50%)`,
        }}
      />
    </div>
  );
};

export const RangeSlider = ({
  min,
  max,
  valueStart,
  valueEnd,
  onChangeStart,
  onChangeEnd,
}: RangeSliderProps) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<"start" | "end" | null>(null);

  const getValueFromPosition = (clientX: number): number => {
    if (!trackRef.current) return min;
    const ratio = ratioAt(clientX, trackRef.current.getBoundingClientRect());
    return Math.round(min + ratio * (max - min));
  };

  // つまみを押したら、指を離すまでトラックが pointer events を受け続ける
  const handlePointerDown =
    (thumb: "start" | "end") => (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      trackRef.current?.setPointerCapture(e.pointerId);
      setDragging(thumb);
    };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const value = getValueFromPosition(e.clientX);

    if (dragging === "start") {
      if (value <= valueEnd) {
        onChangeStart(value);
      }
    } else {
      if (value >= valueStart) {
        onChangeEnd(value);
      }
    }
  };

  const startRatio = (valueStart - min) / (max - min);
  const endRatio = (valueEnd - min) / (max - min);

  return (
    <div
      className="relative h-3 cursor-pointer touch-none"
      ref={trackRef}
      onPointerMove={handlePointerMove}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
    >
      {/* Background track */}
      <div className={track} />

      {/* Active range */}
      <div
        className={range}
        style={{
          left: centerAt(startRatio),
          right: centerAt(1 - endRatio),
        }}
      />

      {/* Start thumb */}
      <div
        className={thumb}
        style={{
          left: centerAt(startRatio),
          transform: `translate(-50%, -50%)`,
        }}
        onPointerDown={handlePointerDown("start")}
      />

      {/* End thumb */}
      <div
        className={thumb}
        style={{
          left: centerAt(endRatio),
          transform: `translate(-50%, -50%)`,
        }}
        onPointerDown={handlePointerDown("end")}
      />
    </div>
  );
};
