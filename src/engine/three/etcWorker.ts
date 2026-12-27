// Packs map pictures (etc.ts, s3tc.ts) away from the game's own thread.
import { encodeWithCopies, type PackKind } from "./etc.ts";

let canvas: OffscreenCanvas | null = null;
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;

onmessage = async (e: MessageEvent<{ id: number; image: ImageBitmap | Blob; solid?: boolean; size?: number; kind?: PackKind }>) => {
  const { id } = e.data;
  let image: ImageBitmap | null = null;
  try {
    // (A photo as it came, or one already opened.)
    image = e.data.image instanceof Blob ? await createImageBitmap(e.data.image, { colorSpaceConversion: "none" }) : e.data.image;
    // (S3TC only takes sizes that halve evenly: another one is drawn at the nearest such size.)
    const fit = (n: number) => (e.data.kind === "s3tc" ? 2 ** Math.max(2, Math.round(Math.log2(n))) : n);
    const w = fit(e.data.size ?? image.width), h = fit(e.data.size ?? image.height);
    canvas ??= new OffscreenCanvas(w, h);
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(image, 0, 0, w, h);
    if (e.data.solid) c.clearRect(0, 0, w, h);
    if (e.data.solid) c.drawImage(image, 0, 0, w, h);
    const px = c.getImageData(0, 0, w, h).data;
    // (The photo map's edge pieces fade out: those keep how see-through they are.)
    let seeThrough = false;
    if (e.data.solid) for (let i = 3; i < px.length && !seeThrough; i += 4) seeThrough = px[i] < 250;
    const levels = encodeWithCopies(px, w, h, seeThrough, e.data.kind);
    post({ id, levels, seeThrough }, levels.map((l) => l.data.buffer as ArrayBuffer));
  } catch (err) {
    post({ id, error: String(err) });
  } finally {
    image?.close();
  }
};
