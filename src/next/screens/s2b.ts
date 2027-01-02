// Live dials (Test3): the stunt biplane's back cockpit (scripts/next/s2b.mjs GAUGES, painted by paint_s2b.py; the front one shows
// the same pictures). All round dials: this kind of playne has no screens.
import { clock, type ScreenData } from "./data.ts";
import { G, Pen, R, W, Y, clamp, dial, dialAt, type Screen } from "./kit.ts";

const DEG = Math.PI / 180;
/** The panel on the cabin's picture: 680 x 360 for 0.68 x 0.36 m; u to the left, v up. */
const at = (u: number, v: number): [number, number] => [((0.5 - u / 0.68) * 680), ((0.215 - v) / 0.36) * 360];
const SUB = "#141517";
type Opt = Partial<Parameters<typeof dial>[6]>;

export function s2b(): Screen<ScreenData>[] {
  const one = (u: number, v: number, size: number, hz: number, name: string, f: (d: ScreenData) => number, o: Opt = {}, more?: (P: Pen, x: number, y: number, r: number, d: ScreenData) => void): Screen<ScreenData> => {
    const [x, y] = at(u, v), r = (size / 2 - 0.0045) * 1000;
    return { round: true, r: dialAt(x, y, r), hz, draw: (P, d) => {
      dial(P, x, y, r, name, clamp(f(d), 0, 1), { bg: SUB, ...o });
      more?.(P, x, y, r, d);
    } };
  };
  /** A coloured band round the edge, on a dial of `lo` to `hi` degrees. */
  const band = (P: Pen, x: number, y: number, r: number, a: number, b: number, col: string, lo = 135, hi = 405) => P.arc(x, y, r * 0.98, lo + (hi - lo) * a, lo + (hi - lo) * b, col, r * 0.06);
  const mark = (P: Pen, x: number, y: number, r: number, k: number, col: string, lo = 135, hi = 405) => {
    const q = (lo + (hi - lo) * k) * DEG;
    P.line([[x + Math.cos(q) * r * 0.7, y + Math.sin(q) * r * 0.7], [x + Math.cos(q) * r * 0.98, y + Math.sin(q) * r * 0.98]], col, r * 0.07);
  };
  // g: -6 to +10, as on an aerobatic meter. The two thin needles stay at the most and the least since take-off.
  const g = (v: number) => clamp((v + 6) / 16, 0, 1);
  const [cx, cy] = at(0, 0.132), compass = { x: Math.round(cx - 27), y: Math.round(cy - 20), w: 54, h: 40 };
  return [
    one(0.172, 0.118, 0.08, 10, "KNOTS", (d) => d.kt / 240, { n: 12, nums: ["0", "40", "80", "120", "160", "200", "240"] }, (P, x, y, r) => {
      band(P, x, y, r, 53 / 240, 134 / 240, G);
      band(P, x, y, r, 134 / 240, 184 / 240, Y);
      mark(P, x, y, r, 184 / 240, R);
    }),
    one(-0.172, 0.118, 0.08, 10, "ALT", () => 0, { n: 10, lo: -90, hi: 270, hands: [] }, (P, x, y, r, d) => {
      for (let i = 0; i < 10; i++) P.text(x + Math.sin(i * 36 * DEG) * r * 0.58, y - Math.cos(i * 36 * DEG) * r * 0.58, String(i), r * 0.17, W);
      // (Long hand: hundreds of feet. Short one: thousands.)
      for (const [turns, len, w] of [[d.alt / 10000, 0.42, 0.11], [(d.alt % 1000) / 1000, 0.8, 0.06]] as const) {
        const q = turns * 360 * DEG;
        P.line([[x - Math.sin(q) * r * 0.16, y + Math.cos(q) * r * 0.16], [x + Math.sin(q) * r * len, y - Math.cos(q) * r * len]], W, r * w);
      }
      P.disc(x, y, r * 0.11, "#969aa0");
    }),
    { r: compass, hz: 8, draw: (P, d) => {
      P.rect(compass.x, compass.y, 54, 40, "#08090a");
      P.clip(compass, () => {
        // The card in its little window, as seen from in front: numbers go by the yellow line.
        for (let a = 0; a < 360; a += 10) {
          const off = ((a - d.hdg + 540) % 360) - 180, x = cx + off * 0.72;
          if (Math.abs(off) > 42) continue;
          P.line([[x, cy + (a % 30 ? 8 : 5)], [x, cy + 15]], W, 1);
          if (a % 30 === 0) P.text(x, cy - 4, ({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[a] ?? String(a / 10), 9, W);
        }
      });
      P.line([[cx, cy - 18], [cx, cy + 18]], "#ffb02a", 1.3);
    } },
    one(0.243, 0.02, 0.07, 10, "G", () => 0, { n: 8, hands: [], nums: ["-6", "-4", "-2", "0", "2", "4", "6", "8", "10"] }, (P, x, y, r, d) => {
      band(P, x, y, r, g(-3), g(6), G);
      mark(P, x, y, r, g(6), R);
      mark(P, x, y, r, g(-3), R);
      for (const [v, col, w, len] of [[d.gMax ?? 1, Y, 0.035, 0.78], [d.gMin ?? 1, Y, 0.035, 0.78], [d.load, W, 0.065, 0.74]] as const) {
        const q = (135 + 270 * g(v)) * DEG;
        P.line([[x - Math.cos(q) * r * 0.16, y - Math.sin(q) * r * 0.16], [x + Math.cos(q) * r * len, y + Math.sin(q) * r * len]], col, r * w);
      }
      P.disc(x, y, r * 0.11, "#969aa0");
    }),
    one(0.158, 0.012, 0.07, 8, "CLIMB", (d) => 0.5 + clamp(d.vs / 4000, -1, 1) * 0.48, { n: 8, lo: 0, hi: 360 }, (P, x, y, r) => {
      for (const [v, t] of [[0, "0"], [1, "1"], [2, "2"], [3, "3"], [-1, "1"], [-2, "2"], [-3, "3"]] as const) {
        const q = (180 + v * 0.48 * 90) * DEG;
        P.text(x + Math.cos(q) * r * 0.58, y + Math.sin(q) * r * 0.58, t, r * 0.16, W);
      }
    }),
    // Manifold pressure, inches: the outside air's with the throttle open.
    one(0, 0.03, 0.062, 4, "MAN IN", (d) => (11 + (29.9 * (1 - d.alt * 6.8754e-6) ** 5.2559 - 11.6) * d.power - 5) / 30, { n: 6, nums: ["5", "15", "25", "35"] }, (P, x, y, r) => band(P, x, y, r, 10 / 30, 25 / 30, G)),
    // The propeller's governor holds 2,700 with the power on.
    one(-0.158, 0.012, 0.07, 6, "RPM", (d) => (700 + 2000 * Math.min(1, d.power * 2.2)) / 3500, { n: 7, nums: ["0", "7", "14", "21", "28", "35"] }, (P, x, y, r) => mark(P, x, y, r, 2700 / 3500, R)),
    { round: true, r: dialAt(...at(-0.243, 0.02), 30.5), hz: 1, same: (d) => clock(d.now) + d.now.getSeconds(), draw: (P, d) => {
      const [x, y] = at(-0.243, 0.02), r = 30.5, s = d.now.getSeconds(), m = d.now.getMinutes() + s / 60, h = (d.now.getHours() % 12) + m / 60;
      dial(P, x, y, r, "CLOCK", 0, { bg: SUB, n: 12, lo: -90, hi: 270, hands: [{ at: h / 12, len: 0.46, w: 3 }, { at: m / 60, len: 0.74, w: 2 }, { at: s / 60, len: 0.8, w: 0.9 }] });
      for (const k of [3, 6, 9, 12]) P.text(x + Math.sin(k * 30 * DEG) * r * 0.58, y - Math.cos(k * 30 * DEG) * r * 0.58, String(k), r * 0.19, W);
    } },
    one(-0.087, 0.062, 0.052, 1, "OIL", (d) => 0.34 + 0.24 * d.power, { n: 4 }, (P, x, y, r) => band(P, x, y, r, 0.25, 0.75, G)),
  ];
}
