// Live cockpit screens (Test3): pieces several playnes' screens share.
import { type ScreenData, comma } from "./data.ts";
import { AMB, Box, C, G, GR, M, Pen, R, W, Y, card, clamp, deg3, horizon, needle, type Rect } from "./kit.ts";

export const DIM = "#4a535e", BAR = "#0e1115";

/** A tape of numbers sliding past a fixed pointer: `per` points a unit, a mark every `step`, a number every `every`. */
export function tape(P: Pen, r: Rect, mid: number, v: number, per: number, step: number, every: number, o: { x0: number; x1: number; tx: number; an: "lm" | "rm"; h: number; col?: string; fmt?: (v: number) => string; least?: number }): void {
  P.clip(r, () => {
    const lo = Math.ceil((v - (r.y + r.h - mid) / per) / step) * step, hi = v + (mid - r.y) / per;
    for (let q = Math.max(lo, o.least ?? -Infinity); q <= hi; q += step) {
      const y = mid - (q - v) * per;
      P.line([[o.x0, y], [o.x1, y]], o.col ?? W, 1.2);
      if (Math.abs(q / every - Math.round(q / every)) < 1e-6) P.text(o.tx, y, o.fmt ? o.fmt(q) : String(q), o.h, W, o.an);
    }
  });
}
/** A black box with the figure right now. */
export function readout(P: Pen, x0: number, x1: number, y: number, half: number, t: string, h: number, col = G, r = 0): void {
  P.rect(x0, y - half, x1 - x0, 2 * half, "#050608", r);
  P.frame(x0, y - half, x1 - x0, 2 * half, W, 1.3, r);
  P.text((x0 + x1) / 2, y, t, h, col);
}
/** A little playne from above. */
export function jet(P: Pen, x: number, y: number, k = 1, col = W): void {
  P.poly([[0, -12], [2.4, -4], [11, 2], [11, 4.5], [2.2, 2.5], [1.8, 8], [5, 11], [0, 10], [-5, 11], [-1.8, 8], [-2.2, 2.5], [-11, 4.5], [-11, 2], [-2.4, -4]].map(([a, b]) => [x + a * k, y + b * k] as const), col);
}
/** An arc with a needle and its figure under it: green up to now, red at the end. */
export function gauge(P: Pen, x: number, y: number, r: number, f: number, t: string, h: number, o: { lo?: number; hi?: number; w?: number; red?: number } = {}): void {
  const lo = o.lo ?? 150, hi = o.hi ?? 380, w = o.w ?? 3.2, a = lo + (hi - lo) * clamp(f, 0, 1), red = hi - (hi - lo) * (o.red ?? 0.052);
  P.arc(x, y, r, lo, hi, "#3c444e", w);
  P.arc(x, y, r, lo, a, G, w);
  P.arc(x, y, r, red, hi, R, w);
  const q = (a * Math.PI) / 180;
  P.line([[x, y], [x + Math.cos(q) * r, y + Math.sin(q) * r]], W, 1.6);
  P.text(x, y + r * 0.62, t, h, a > red ? R : G);
}
export function rows(b: Box, x0: number, x1: number, y0: number, dy: number, items: [string, string, string][]): void {
  items.forEach(([t, v, c], i) => {
    b.text(x0, y0 + i * dy, t, 7, GR, "lm");
    b.text(x1, y0 + i * dy, v, 8, c, "rm");
  });
}
/** The small round-the-world standby display: its own horizon, speed, height and heading. */
export function standby(P: Pen, r: Rect, d: ScreenData): void {
  const b = new Box(P, r), at = b.p(0.5, 0.5);
  horizon(P, r, at[0], at[1], 1000, 1000, 0.0022, d.pitch, d.bank, 0.014);
  b.line([[0.3, 0.5], [0.42, 0.5], [0.46, 0.54]], Y, 3);
  b.line([[0.7, 0.5], [0.58, 0.5], [0.54, 0.54]], Y, 3);
  b.rect(0, 0.12, 0.22, 0.88, "#141a22");
  b.rect(0.76, 0.12, 1, 0.88, "#141a22");
  const side = (x: number, w: number): Rect => ({ x: r.x + x * r.w, y: r.y + 0.12 * r.h, w: w * r.w, h: 0.76 * r.h });
  tape(P, side(0, 0.22), at[1], d.kt, (0.15 * r.h) / 10, 10, 10, { x0: r.x + 0.19 * r.w, x1: r.x + 0.22 * r.w, tx: r.x + 0.17 * r.w, an: "rm", h: 8, least: 0 });
  tape(P, side(0.76, 0.24), at[1], d.alt / 100, 0.15 * r.h / 2, 1, 2, { x0: r.x + 0.76 * r.w, x1: r.x + 0.785 * r.w, tx: r.x + 0.8 * r.w, an: "lm", h: 8 });
  b.rect(0, 0, 1, 0.11, "#0c0e11");
  b.rect(0, 0.89, 1, 1, "#0c0e11");
  b.rect(0, 0.44, 0.22, 0.56, "#040506");
  b.text(0.11, 0.5, String(Math.round(d.kt)), 10, G);
  b.rect(0.76, 0.44, 1, 0.56, "#040506");
  b.text(0.88, 0.5, String(Math.round(d.alt / 20) * 20), d.alt >= 9990 ? 8 : 10, G);
  b.text(0.5, 0.055, "STBY   29.92", 7, C);
  b.text(0.5, 0.945, `HDG ${deg3(d.hdg)}`, 7.5, W);
}
/** The rose at the bottom of a flight display: only its top shows. */
export function halfRose(P: Pen, x: number, y: number, r: number, d: ScreenData, o: { h: number; tick: [number, number]; at: number; tip: number; w?: number }): void {
  P.disc(x, y, r, "#12161c");
  card(P, x, y, r, d.hdg, { h: o.h, at: o.at, tick: o.tick, half: 72 });
  if (d.to) needle(P, x, y, d.brg - d.hdg, 6, o.tip, o.w ?? 2.6);
  P.poly([[x, y - r - 2], [x - 6, y - r - 12], [x + 6, y - r - 12]], Y);
}
export const altText = (ft: number): string => String(Math.round(ft / 20) * 20);
export const fl = (ft: number): string => (ft >= 17950 ? `FL${Math.round(ft / 100)}` : comma(Math.round(ft / 100) * 100));
export { AMB, M };
