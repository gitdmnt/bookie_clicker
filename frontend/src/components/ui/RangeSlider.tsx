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
  color?: "pink" | "yellow";
}

export const SingleSlider = ({
  min,
  max,
  value,
  onChange,
  color = "pink",
}: SingleSliderProps) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const getValueFromPosition = (clientX: number): number => {
    if (!trackRef.current) return min;
    const rect = trackRef.current.getBoundingClientRect();
    const percentage = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / rect.width)
    );
    return Math.round(min + percentage * (max - min));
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

  const percentage = ((value - min) / (max - min)) * 100;
  const thumbColor = color === "yellow" ? "bg-nb-yellow" : "bg-nb-pink-500";
  const thumbHoverColor =
    color === "yellow" ? "hover:bg-nb-yellow/80" : "hover:bg-nb-pink-600";
  const activeColor = color === "yellow" ? "bg-nb-yellow/30" : "bg-nb-pink-200";

  return (
    <div
      className="relative h-3 cursor-pointer touch-none"
      ref={trackRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
    >
      {/* Background track */}
      <div className="absolute inset-0 rounded-full border-3 border-black bg-white shadow-brutal-sm" />

      {/* Active range */}
      <div
        className={`absolute top-0 h-3 rounded-l-full border-y-3 border-l-3 border-black pointer-events-none ${activeColor}`}
        style={{
          width: `${percentage}%`,
        }}
      />

      {/* Thumb */}
      <div
        className={`absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full ${thumbColor} border-3 border-black cursor-grab active:cursor-grabbing shadow-brutal-sm ${thumbHoverColor} transition-colors z-10`}
        style={{
          left: `${percentage}%`,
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
    const rect = trackRef.current.getBoundingClientRect();
    const percentage = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / rect.width)
    );
    return Math.round(min + percentage * (max - min));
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

  const startPercentage = ((valueStart - min) / (max - min)) * 100;
  const endPercentage = ((valueEnd - min) / (max - min)) * 100;

  return (
    <div
      className="relative h-3 cursor-pointer touch-none"
      ref={trackRef}
      onPointerMove={handlePointerMove}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
    >
      {/* Background track */}
      <div className="absolute inset-0 rounded-full border-3 border-black bg-white shadow-brutal-sm" />

      {/* Active range */}
      <div
        className="absolute top-0 h-3 rounded-full bg-nb-pink-200 border-y-3 border-black pointer-events-none"
        style={{
          left: `${startPercentage}%`,
          right: `${100 - endPercentage}%`,
        }}
      />

      {/* Start thumb */}
      <div
        className="absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-nb-pink-500 border-3 border-black cursor-grab active:cursor-grabbing shadow-brutal-sm hover:bg-nb-pink-600 transition-colors z-10"
        style={{
          left: `${startPercentage}%`,
          transform: `translate(-50%, -50%)`,
        }}
        onPointerDown={handlePointerDown("start")}
      />

      {/* End thumb */}
      <div
        className="absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-nb-pink-500 border-3 border-black cursor-grab active:cursor-grabbing shadow-brutal-sm hover:bg-nb-pink-600 transition-colors z-10"
        style={{
          left: `${endPercentage}%`,
          transform: `translate(-50%, -50%)`,
        }}
        onPointerDown={handlePointerDown("end")}
      />
    </div>
  );
};
