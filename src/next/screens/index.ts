// Live cockpit screens (Test3). The cabin's picture (one big one, on the graphics chip) holds every screen and dial; each of
// them is drawn again on a small canvas of its own when its turn comes, and only that piece is sent to the chip.
// Owner, 29 Dec 2026: "I'd like to make every single cockpit screen be fed live data if it is available."
import type { EngineModel, PicturePart } from "../../engine/types.ts";
import type { ScreenData } from "./data.ts";
import { c172 } from "./c172.ts";
import { jetScreens } from "./jets.ts";
import { Pen, type Screen } from "./kit.ts";
import { s2b } from "./s2b.ts";
import { ch47, f16, sr71, v22 } from "./military.ts";

export type { Port, ScreenData } from "./data.ts";

export function screensOf(id: string): Screen<ScreenData>[] {
  const own: Record<string, () => Screen<ScreenData>[]> = { c172, ch47, v22, f16, sr71, s2b };
  return own[id]?.() ?? jetScreens(id);
}

/** A round dial in 16 level strips, from one side of the disc to the other. */
export function disc(size: number): { x: number; y: number; w: number; h: number }[] {
  const n = 16, r = size / 2, out = [];
  for (let i = 0; i < n; i++) {
    const y0 = Math.round(r - r * Math.cos((Math.PI * i) / n)), y1 = Math.round(r - r * Math.cos((Math.PI * (i + 1)) / n)), half = r * Math.sin((Math.PI * (i + 0.5)) / n), x0 = Math.max(0, Math.round(r - half)), x1 = Math.min(size, Math.round(r + half));
    if (y1 > y0 && x1 > x0) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  return out;
}

interface Piece { s: Screen<ScreenData>; part: PicturePart; pen: Pen; last: number; shown: string | null }
/** The flight displays move together with the playne: this many times a second or more. The others take turns. */
const QUICK = 8;

export class LiveScreens {
  private pieces: Piece[];
  private stamp = "";
  /** Every screen has been drawn at least once on the picture the chip holds now (the moving horizons then hold still). */
  on = false;

  constructor(id: string) {
    this.pieces = screensOf(id).map((s) => {
      const canvas = document.createElement("canvas");
      canvas.width = s.r.w;
      canvas.height = s.r.h;
      // (Kept in ordinary memory: it is sent on right after it is drawn.)
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      return { s, part: { canvas, x: s.r.x, y: s.r.y, only: s.round ? disc(s.r.w) : undefined }, pen: new Pen(c), last: -Infinity, shown: null };
    });
  }

  get count(): number {
    return this.pieces.length;
  }

  /** `t` = milliseconds now; `slow` = seen from the cabin, not the pilot's seat (half as often). */
  tick(model: EngineModel | null, t: number, data: () => ScreenData, slow: boolean): void {
    const stamp = model?.pictureStamp?.();
    if (!stamp || !model?.paint) return;
    if (stamp !== this.stamp) {
      // A new picture (just loaded, or the graphics were reset): everything again.
      this.stamp = stamp;
      this.on = false;
      for (const p of this.pieces) p.last = -Infinity;
    }
    const k = slow ? 2 : 1, due = (p: Piece) => t - p.last >= (1000 / p.s.hz) * k - 4;
    const quick = this.pieces.filter((p) => p.s.hz >= QUICK && due(p));
    // The slower ones two at a time, the longest overdue first (three at a time until each has been drawn once).
    const rest = this.pieces.filter((p) => p.s.hz < QUICK && due(p)).sort((a, b) => (t - b.last) * b.s.hz - (t - a.last) * a.s.hz || 0);
    const fresh = rest.filter((p) => p.last === -Infinity);
    const now = [...quick, ...(fresh.length ? fresh.slice(0, 3) : rest.slice(0, 2))];
    if (!now.length) return;
    const d = data(), send: PicturePart[] = [];
    for (const p of now) {
      const says = p.s.same?.(d) ?? null, first = p.last === -Infinity;
      p.last = t;
      if (!first && says !== null && says === p.shown) continue;
      p.shown = says;
      const c = p.pen.c;
      c.setTransform(1, 0, 0, 1, -p.s.r.x, -p.s.r.y);
      p.s.draw(p.pen, d);
      send.push(p.part);
    }
    if (send.length) model.paint(send);
    this.on = true;
  }
}
