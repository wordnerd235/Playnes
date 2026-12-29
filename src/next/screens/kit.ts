// Live cockpit screens (Test3): the drawing kit. The same strokes as the painters' own (scripts/next/draw.py and
// cabin_paint.py's Box), in the same places on the cabin's picture, so a live screen looks just like the painted one.

export interface Rect { x: number; y: number; w: number; h: number }
export const W = "#ffffff", Y = "#ffd21f", G = "#38e070", C = "#4fd0f0", M = "#ea4fe0", R = "#ff4a3d", GR = "#8b939c", AMB = "#ffb648";
const FONT = 'Inter, "Helvetica Neue", "Segoe UI", system-ui, sans-serif', DEG = Math.PI / 180;
export type Anchor = "mm" | "lm" | "rm";

/** Draws in the picture's own points. */
export class Pen {
  constructor(readonly c: CanvasRenderingContext2D) {}
  rect(x: number, y: number, w: number, h: number, col: string, r = 0): void {
    const c = this.c;
    c.fillStyle = col;
    if (!r) return c.fillRect(x, y, w, h);
    c.beginPath();
    c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    c.fill();
  }
  frame(x: number, y: number, w: number, h: number, col: string, t = 1, r = 0): void {
    const c = this.c;
    c.strokeStyle = col;
    c.lineWidth = t;
    c.beginPath();
    c.roundRect(x + t / 2, y + t / 2, w - t, h - t, r);
    c.stroke();
  }
  line(pts: readonly (readonly [number, number])[], col: string, w = 1): void {
    const c = this.c;
    c.strokeStyle = col;
    c.lineWidth = w;
    c.lineJoin = "round";
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  }
  poly(pts: readonly (readonly [number, number])[], col: string): void {
    const c = this.c;
    c.fillStyle = col;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fill();
  }
  disc(x: number, y: number, r: number, col: string): void {
    const c = this.c;
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  /** Part of a circle, in degrees clockwise from the right. */
  arc(x: number, y: number, r: number, a: number, b: number, col: string, t = 1): void {
    const c = this.c;
    c.strokeStyle = col;
    c.lineWidth = t;
    c.beginPath();
    c.arc(x, y, Math.max(0.1, r - t / 2), a * DEG, b * DEG);
    c.stroke();
  }
  ring(x: number, y: number, r: number, col: string, t = 1): void {
    this.arc(x, y, r, 0, 360, col, t);
  }
  /** `h` is the height of a capital. */
  text(x: number, y: number, t: string, h: number, col: string, a: Anchor = "mm"): void {
    const c = this.c;
    c.fillStyle = col;
    c.font = `600 ${(h / 0.727).toFixed(1)}px ${FONT}`;
    c.textAlign = a === "mm" ? "center" : a === "lm" ? "left" : "right";
    c.textBaseline = "alphabetic";
    c.fillText(t, x, y + h / 2);
  }
  /** Draw with everything outside a box left alone. */
  clip(r: Rect, draw: () => void, round = 0): void {
    const c = this.c;
    c.save();
    c.beginPath();
    if (round) c.arc(r.x + r.w / 2, r.y + r.h / 2, round, 0, 2 * Math.PI);
    else c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    draw();
    c.restore();
  }
}

/** Draws in 0..1 of one place (sizes of text, rings and lines stay in points). */
export class Box {
  readonly w: number;
  readonly h: number;
  constructor(readonly P: Pen, readonly r: Rect) {
    this.w = r.w;
    this.h = r.h;
  }
  p(a: number, b: number): [number, number] {
    return [this.r.x + a * this.r.w, this.r.y + b * this.r.h];
  }
  rect(a: number, b: number, c: number, d: number, col: string, r = 0): void {
    this.P.rect(...this.p(a, b), (c - a) * this.w, (d - b) * this.h, col, r);
  }
  frame(a: number, b: number, c: number, d: number, col: string, t = 1, r = 0): void {
    this.P.frame(...this.p(a, b), (c - a) * this.w, (d - b) * this.h, col, t, r);
  }
  line(pts: readonly (readonly [number, number])[], col: string, w = 1): void {
    this.P.line(pts.map(([x, y]) => this.p(x, y)), col, w);
  }
  poly(pts: readonly (readonly [number, number])[], col: string): void {
    this.P.poly(pts.map(([x, y]) => this.p(x, y)), col);
  }
  text(a: number, b: number, t: string, h: number, col = W, an: Anchor = "mm"): void {
    this.P.text(...this.p(a, b), t, h, col, an);
  }
  disc(a: number, b: number, r: number, col: string): void {
    this.P.disc(...this.p(a, b), r, col);
  }
  ring(a: number, b: number, r: number, col: string, t = 1): void {
    this.P.ring(...this.p(a, b), r, col, t);
  }
  arc(a: number, b: number, r: number, q: number, z: number, col: string, t = 1): void {
    this.P.arc(...this.p(a, b), r, q, z, col, t);
  }
}

export const sub = (r: Rect, a: number, b: number, c: number, d: number): Rect => ({ x: r.x + a * r.w, y: r.y + b * r.h, w: (c - a) * r.w, h: (d - b) * r.h });
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const deg3 = (v: number): string => String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, "0");

/** One piece of the picture that is drawn again now and then. */
export interface Screen<D> {
  r: Rect;
  /** Times a second. */
  hz: number;
  draw(P: Pen, d: D): void;
  /** Round (a dial): the corners of its square stay as they are on the picture. */
  round?: boolean;
  /** What it shows, in short: not drawn again while this stays the same. */
  same?(d: D): string;
}

export interface Horizon { sky: [string, string]; ground: [string, string]; line?: string; ink?: string }
export const BLUE: Horizon = { sky: ["#165f9f", "#4690d6"], ground: ["#8a5a2c", "#4a3016"] };
/**
 * The sky and the ground as the nose and wings lie. `cx, cy` is where the middle of the attitude display is, `kx, ky` points
 * per metre on the real screen, `degM` metres a degree. Ladder marks every 5 degrees (`ladder` = half their width in metres).
 */
export function horizon(P: Pen, r: Rect, cx: number, cy: number, kx: number, ky: number, degM: number, pitch: number, bank: number, ladder = 0, look: Horizon = BLUE): void {
  const c = P.c, L = 1.5, line = look.line ?? W, ink = look.ink ?? W;
  P.clip(r, () => {
    c.translate(cx, cy);
    c.scale(kx, ky);
    c.rotate(-bank * DEG);
    // (Steep up or down, a strip of the other half always stays in view, as on the real ones.)
    const y = clamp(pitch, -26, 26) * degM;
    const paint = (a: string, b: string, y0: number, y1: number, h: number) => {
      const g = c.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      c.fillStyle = g;
      c.fillRect(-L, Math.min(y0, y0 + h), 2 * L, Math.abs(h));
    };
    paint(look.sky[1], look.sky[0], y, y - 25 * degM, -L);
    paint(look.ground[0], look.ground[1], y, y + 25 * degM, L);
    c.strokeStyle = line;
    c.lineWidth = 0.0011;
    c.beginPath();
    c.moveTo(-L, y);
    c.lineTo(L, y);
    c.stroke();
    if (!ladder) return;
    c.lineWidth = 0.0009;
    c.strokeStyle = c.fillStyle = ink;
    c.textBaseline = "middle";
    c.textAlign = "center";
    const near = Math.round(clamp(pitch, -80, 80) / 5) * 5, h = degM * 2.1;
    c.font = `600 100px ${FONT}`;
    for (let k = near - 20; k <= near + 20; k += 5) {
      if (!k || Math.abs(k) > 90) continue;
      const yy = (pitch - k) * degM, w = k % 10 ? ladder * 0.5 : ladder;
      c.beginPath();
      c.moveTo(-w, yy);
      c.lineTo(w, yy);
      c.stroke();
      if (k % 10) continue;
      for (const s of [-1, 1]) {
        c.save();
        c.translate(s * (w + h * 1.1), yy);
        c.scale(h / 72, h / 72);
        c.fillText(String(Math.abs(k)), 0, 0);
        c.restore();
      }
    }
  });
}

/** A round dial's face, its needle(s) and name. `bg` fills the corners of its square. */
export interface DialLook { n?: number; lo?: number; hi?: number; nums?: string[]; bg: string; ring?: number; hands?: { at: number; len: number; w: number }[]; centre?: string; under?: number }
export function dial(P: Pen, x: number, y: number, r: number, label: string, at: number, o: DialLook): void {
  const { n = 6, lo = 135, hi = 405 } = o, ring = o.ring ?? 1;
  P.rect(x - r, y - r, 2 * r, 2 * r, o.bg);
  P.disc(x, y, r * 1.12, "#141618");
  P.disc(x, y, r * ring, "#090a0b");
  for (let k = 0; k <= 2 * n; k++) {
    const q = (lo + ((hi - lo) * k) / (2 * n)) * DEG, m = k % 2 ? 0.83 : 0.74;
    P.line([[x + Math.cos(q) * r * 0.93, y + Math.sin(q) * r * 0.93], [x + Math.cos(q) * r * m, y + Math.sin(q) * r * m]], W, k % 2 ? 0.9 : 1.4);
  }
  o.nums?.forEach((t, i) => {
    const q = (lo + ((hi - lo) * i) / (o.nums!.length - 1)) * DEG;
    P.text(x + Math.cos(q) * r * 0.55, y + Math.sin(q) * r * 0.55, t, r * 0.17, W);
  });
  // (Clear of the numbers, where there are some.)
  P.text(x, y + r * (o.nums && !o.under ? 0.64 : o.under ?? 0.4), label, r * (label.length < 6 ? 0.2 : 0.16), W);
  if (o.centre) P.text(x, y + r * 0.68, o.centre, r * 0.2, AMB);
  for (const h of o.hands ?? [{ at, len: 0.74, w: Math.max(1.6, r * 0.06) }]) {
    const q = (lo + (hi - lo) * h.at) * DEG;
    P.line([[x - Math.cos(q) * r * 0.2, y - Math.sin(q) * r * 0.2], [x + Math.cos(q) * r * h.len, y + Math.sin(q) * r * h.len]], W, h.w);
  }
  P.disc(x, y, r * 0.11, "#969aa0");
}
export const dialAt = (x: number, y: number, r: number): Rect => ({ x: Math.round(x - r), y: Math.round(y - r), w: Math.round(2 * r), h: Math.round(2 * r) });

/** A compass card (or the top of one) with the way the nose points at the top. */
export function card(P: Pen, x: number, y: number, r: number, heading: number, o: { h: number; at: number; tick?: [number, number]; half?: number; col?: string }): void {
  const [big, small] = o.tick ?? [8, 4], half = o.half ?? 180;
  for (let a = 0; a < 360; a += 10) {
    const d = ((a - heading + 540) % 360) - 180;
    if (Math.abs(d) > half) continue;
    const t = d * DEG, u = a % 30 ? small : big, s = Math.sin(t), c = Math.cos(t);
    P.line([[x + s * r, y - c * r], [x + s * (r - u), y - c * (r - u)]], o.col ?? W, 1.2);
    if (a % 30 === 0) P.text(x + s * o.at, y - c * o.at, ({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[a] ?? String(a / 10), o.h, o.col ?? W);
  }
}
/** The magenta course needle: from the middle towards a bearing. */
export function needle(P: Pen, x: number, y: number, rel: number, r0: number, r1: number, w: number, col = M): void {
  const s = Math.sin(rel * DEG), c = Math.cos(rel * DEG), h = w * 4.6;
  P.line([[x + s * r0, y - c * r0], [x + s * (r1 - h), y - c * (r1 - h)]], col, w);
  P.poly([[x + s * r1, y - c * r1], [x + s * (r1 - h) - c * h * 0.42, y - c * (r1 - h) - s * h * 0.42], [x + s * (r1 - h) + c * h * 0.42, y - c * (r1 - h) + s * h * 0.42]], col);
}
