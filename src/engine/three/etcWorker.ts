// Packs map pictures (etc.ts) away from the game's own thread.
import { encodeWithCopies } from "./etc.ts";

let canvas: OffscreenCanvas | null = null;
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;

onmessage = (e: MessageEvent<{ id: number; image: ImageBitmap }>) => {
  const { id, image } = e.data;
  try {
    const { width: w, height: h } = image;
    canvas ??= new OffscreenCanvas(w, h);
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(image, 0, 0);
    const levels = encodeWithCopies(c.getImageData(0, 0, w, h).data, w, h);
    post({ id, levels }, levels.map((l) => l.data.buffer as ArrayBuffer));
  } catch (err) {
    post({ id, error: String(err) });
  } finally {
    image.close();
  }
};
