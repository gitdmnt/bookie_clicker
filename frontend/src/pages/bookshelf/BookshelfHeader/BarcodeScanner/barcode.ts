import { BinaryBitmap, EAN13Reader, HybridBinarizer, RGBLuminanceSource } from "@zxing/library";

export function isBookBarcode(value: string): boolean {
  if (!/^(978|979|278|279)\d{10}$/.test(value)) return false;
  const sum = [...value].reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return sum % 10 === 0;
}

type Detector = { detect: (video: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

export async function createDetector(): Promise<Detector> {
  const NativeDetector = (globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  if (NativeDetector) {
    try {
      if (!NativeDetector.getSupportedFormats || (await NativeDetector.getSupportedFormats()).includes("ean_13")) {
        return new NativeDetector({ formats: ["ean_13"] });
      }
    } catch {}
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("unsupported");
  const reader = new EAN13Reader();
  return {
    async detect(video) {
      if (!video.videoWidth || !video.videoHeight) return [];
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const luminance = new Uint8ClampedArray(image.width * image.height);
      for (let i = 0; i < luminance.length; i++) {
        luminance[i] = (image.data[i * 4] + 2 * image.data[i * 4 + 1] + image.data[i * 4 + 2]) / 4;
      }
      const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, image.width, image.height)));
      try {
        return [{ rawValue: reader.decode(bitmap).getText() }];
      } catch {
        return [];
      }
    },
  };
}
