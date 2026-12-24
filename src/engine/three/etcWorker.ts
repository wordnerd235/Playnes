// Packs map pictures (etc.ts) away from the game's own thread.
import { encodeWithCopies } from "./etc.ts";

let canvas: OffscreenCanvas | null = null;
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;

onmessage = async (e: MessageEvent<{ id: number; image: ImageBitmap | Blob; solid?: boolean }>) => {
  const { id } = e.data;
  let image: ImageBitmap | null = null;
  try {
    // (A photo as it came, or one already opened.)
    image = e.data.image instanceof Blob ? await createImageBitmap(e.data.image, { colorSpaceConversion: "none" }) : e.data.image;
    const { width: w, height: h } = image;
    canvas ??= new OffscreenCanvas(w, h);
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(image, 0, 0);
    if (e.data.solid) c.clearRect(0, 0, w, h);
    if (e.data.solid) c.drawImage(image, 0, 0);
    const px = c.getImageData(0, 0, w, h).data;
    // (Packed pictures can't be see-through: the photo map's edge pieces stay as they are.)
    if (e.data.solid) for (let i = 3; i < px.length; i += 4) if (px[i] < 250) throw new Error("see-through");
    const levels = encodeWithCopies(px, w, h);
    post({ id, levels }, levels.map((l) => l.data.buffer as ArrayBuffer));
  } catch (err) {
    post({ id, error: String(err) });
  } finally {
    image?.close();
  }
};
