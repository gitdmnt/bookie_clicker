import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import BarcodeScanner from "./index";
import { createDetector, isBookBarcode } from "./barcode";

describe("本のバーコード", () => {
  const valid = (prefix: string) => {
    const first = prefix + "000000000";
    const sum = [...first].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
    return first + ((10 - sum % 10) % 10);
  };
  it.each(["978", "979", "278", "279"])("%s を受け入れる", (prefix) => {
    expect(isBookBarcode(valid(prefix))).toBe(true);
  });
  it.each(["192", "291", "292", "123"])("%s を無視する", (prefix) => {
    expect(isBookBarcode(valid(prefix))).toBe(false);
  });
  it("桁数とチェックデジットを検証する", () => {
    expect(isBookBarcode("978400000000" )).toBe(false);
    expect(isBookBarcode("97840000000000")).toBe(false);
    expect(isBookBarcode("9784000000001")).toBe(false);
    expect(isBookBarcode("97840000000x0")).toBe(false);
  });
});

describe("スキャナ", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("標準検出器がない場合も端末内で EAN-13 を読み取る", async () => {
    vi.stubGlobal("BarcodeDetector", undefined);
    const width = 420, height = 120;
    const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
    const alternate = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
    const digits = "9784003101018";
    const parity = "LGGLGL";
    const bars = "101" + [...digits.slice(1, 7)].map((d, i) => (parity[i] === "L" ? left : alternate)[Number(d)]).join("") + "01010" + [...digits.slice(7)].map((d) => [...left[Number(d)]].map((bit) => bit === "0" ? "1" : "0").join("")).join("") + "101";
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const color = bars[Math.floor((x - 20) / 4)] === "1" ? 0 : 255;
      data.set([color, color, color, 255], (y * width + x) * 4);
    }
    const context = { drawImage: vi.fn(), getImageData: () => ({ data, width, height }) };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    try {
      const detector = await createDetector();
      const video = { videoWidth: width, videoHeight: height } as HTMLVideoElement;
      expect(await detector.detect(video)).toEqual([{ rawValue: "9784003101018" }]);
    } finally {
      spy.mockRestore();
    }
  });
  it("標準検出器で有効な値を読み取り、カメラを停止する", async () => {
    const stop = vi.fn();
    const success = vi.fn();
    const detect = vi.fn().mockResolvedValue([{ rawValue: "1920000000000" }, { rawValue: "9784003101018" }]);
    vi.stubGlobal("BarcodeDetector", class { detect = detect; });
    const stream = new MediaStream();
    stream.getTracks = () => [{ stop } as unknown as MediaStreamTrack];
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    render(<BarcodeScanner onClose={vi.fn()} onScanSuccess={success} />);
    await waitFor(() => expect(success).toHaveBeenCalledWith("9784003101018"));
    expect(stop).toHaveBeenCalledOnce();
  });
  it("権限拒否を表示する", async () => {
    vi.stubGlobal("BarcodeDetector", class {});
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new DOMException("", "NotAllowedError")) } });
    render(<BarcodeScanner onClose={vi.fn()} onScanSuccess={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("カメラの使用が許可されていません");
  });
  it("カメラ非対応を表示する", async () => {
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: undefined });
    render(<BarcodeScanner onClose={vi.fn()} onScanSuccess={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("カメラを使用できません");
  });
  it("アンマウント時にカメラを停止する", async () => {
    const stop = vi.fn();
    const detect = vi.fn().mockResolvedValue([]);
    vi.stubGlobal("BarcodeDetector", class { detect = detect; });
    const stream = new MediaStream();
    stream.getTracks = () => [{ stop } as unknown as MediaStreamTrack];
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    const view = render(<BarcodeScanner onClose={vi.fn()} onScanSuccess={vi.fn()} />);
    await waitFor(() => expect(detect).toHaveBeenCalled());
    view.unmount();
    expect(stop).toHaveBeenCalledOnce();
  });
  it("終了後にカメラ権限が許可されても停止する", async () => {
    const stop = vi.fn();
    let resolve!: (stream: unknown) => void;
    const getUserMedia = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    vi.stubGlobal("BarcodeDetector", class {});
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
    const view = render(<BarcodeScanner onClose={vi.fn()} onScanSuccess={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    view.unmount();
    resolve({ getTracks: () => [{ stop }] });
    await waitFor(() => expect(stop).toHaveBeenCalledOnce());
  });
});
