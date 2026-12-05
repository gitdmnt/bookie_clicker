import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { RangeSlider, SingleSlider } from "./RangeSlider";

// つまみの中心は溝の両端から半径 12px 内側を動く。溝を left -12、幅 124 にして、中心の動く範囲を 0 から 100 にし、clientX をそのまま割合として扱えるようにする
const layoutTrack = (track: Element) => {
  vi.spyOn(track, "getBoundingClientRect").mockReturnValue({
    left: -12, top: 0, right: 112, bottom: 12, width: 124, height: 12, x: -12, y: 0,
    toJSON: () => ({}),
  });
};
const touch = { pointerId: 1, pointerType: "touch", isPrimary: true };

afterEach(() => vi.restoreAllMocks());

describe("SingleSlider", () => {
  it("指で押してなぞると値が追従する", () => {
    const onChange = vi.fn();
    const { container } = render(
      <SingleSlider min={1} max={101} value={1} onChange={onChange} />,
    );
    const track = container.firstElementChild!;
    layoutTrack(track);

    fireEvent.pointerDown(track, { ...touch, clientX: 10 });
    fireEvent.pointerMove(track, { ...touch, clientX: 50 });
    fireEvent.pointerMove(track, { ...touch, clientX: 80 });

    expect(onChange.mock.calls.map(([v]) => v)).toEqual([11, 51, 81]);
  });

  it("押していない指の動きでは値を変えない", () => {
    const onChange = vi.fn();
    const { container } = render(
      <SingleSlider min={1} max={101} value={1} onChange={onChange} />,
    );
    const track = container.firstElementChild!;
    layoutTrack(track);

    fireEvent.pointerMove(track, { ...touch, clientX: 50 });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("ブラウザのスクロールに指を取られないよう touch-action を止める", () => {
    const { container } = render(
      <SingleSlider min={1} max={5} value={3} onChange={() => {}} />,
    );
    expect(container.firstElementChild!.className).toContain("touch-none");
  });
});

describe("RangeSlider", () => {
  it("つまみを指でなぞると開始と終了がそれぞれ動く", () => {
    const onChangeStart = vi.fn();
    const onChangeEnd = vi.fn();
    const { container } = render(
      <RangeSlider
        min={1}
        max={101}
        valueStart={21}
        valueEnd={61}
        onChangeStart={onChangeStart}
        onChangeEnd={onChangeEnd}
      />,
    );
    const track = container.firstElementChild!;
    layoutTrack(track);
    expect(track.className).toContain("touch-none");
    const [startThumb, endThumb] = track.querySelectorAll(".z-10");

    fireEvent.pointerDown(endThumb, { ...touch, clientX: 60 });
    fireEvent.pointerMove(track, { ...touch, clientX: 90 });
    fireEvent.pointerUp(track, touch);
    expect(onChangeEnd).toHaveBeenLastCalledWith(91);

    fireEvent.pointerDown(startThumb, { ...touch, pointerId: 2, clientX: 20 });
    fireEvent.pointerMove(track, { ...touch, pointerId: 2, clientX: 5 });
    fireEvent.pointerUp(track, { ...touch, pointerId: 2 });
    expect(onChangeStart).toHaveBeenLastCalledWith(6);

    // 指を離した後の動きは無視する
    onChangeStart.mockClear();
    onChangeEnd.mockClear();
    fireEvent.pointerMove(track, { ...touch, clientX: 30 });
    expect(onChangeStart).not.toHaveBeenCalled();
    expect(onChangeEnd).not.toHaveBeenCalled();
  });
});
