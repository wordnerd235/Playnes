// Live cockpit screens (Test3): the twelve business jets. The same layout as their painter (scripts/next/cockpit_paint.py).
import J from "./jets.json";
import { cabinAlt, clock, comma, engine, eta, ete, eteShort, flapText, gearText, minutes, signed, tat, utc, windText, type ScreenData } from "./data.ts";
import { AMB, Box, C, G, GR, M, Pen, R, W, Y, card, clamp, deg3, horizon, needle, sub, type Rect, type Screen } from "./kit.ts";
import { moving, range } from "./map.ts";
import { BAR, DIM, altText, fl, gauge, jet, readout, rows, standby, tape } from "./parts.ts";

type Look = (typeof J)["g700"];
/** Places on the cabin's picture (scripts/next/atlas.mjs). */
export const IN = {
  pfd: { x: 0, y: 0, w: 512, h: 344 }, mfd: { x: 512, y: 0, w: 512, h: 344 }, eng: { x: 1024, y: 0, w: 512, h: 344 }, monitor: { x: 1536, y: 0, w: 512, h: 288 },
  ball: { x: 1536, y: 292, w: 218, h: 218 }, stby: { x: 1760, y: 292, w: 140, h: 140 }, cdu: { x: 1904, y: 292, w: 142, h: 218 }, tab: { x: 834, y: 348, w: 190, h: 300 },
};
/** Fuel each engine burns at full power down low, pounds an hour. */
const BURN: Record<string, number> = { phenom100: 640, phenom300: 1200, hondajet: 760, pc12: 480, pc24: 1250, latitude: 1900, praetor600: 2500, challenger3500: 2400, falcon8x: 2200, g650er: 4600, g700: 4900, global8000: 4900 };

function pfd(P: Pen, r: Rect, d: ScreenData, J: Look, full: Rect): void {
  const b = new Box(P, r), tall = !!J.tall, n = r.w < 400, w = r.w, top = tall ? 0.055 : 0.1, low = tall ? 0.5 : 0.74, a0 = top + 0.075, a1 = low - 0.065;
  // The horizon goes on behind everything, in step with the ball that shows in the middle.
  const [wx, wy, , wh] = J.win, m = wy, X = full.x + wx * full.w, Y0 = full.y + wy * full.h;
  horizon(P, { ...r, h: low * r.h }, X, Y0, full.w / J.w, full.h / J.h, (wh * J.h) / 17, d.pitch, d.bank);
  b.rect(0, 0, 1, top, BAR);
  b.rect(0, low, 1, 1, "#0c0f13");
  const near = Math.abs(d.alt - d.selAlt), up = near < 150 ? "ALT" : d.vs > 300 ? "CLB" : d.vs < -300 ? "DES" : "PTCH", nav = d.to ? (d.ap ? G : W) : DIM;
  const marks: [string, number, string][] = n
    ? [["AP", 0.12, d.ap ? G : DIM], ["LNAV", 0.34, nav], [up, 0.62, d.ap ? G : W], ["AT", 0.86, d.ap ? G : DIM]]
    : [["AP", 0.1, d.ap ? G : DIM], ["YD", 0.17, d.ground ? DIM : G], ["LNAV", 0.33, nav], [up, 0.47, d.ap ? G : W], ["ALTS", 0.6, near < 1000 ? W : DIM], ["AT", 0.74, d.ap ? G : DIM], [String(Math.round(d.selKt)), 0.86, C]];
  for (const [t, x, c] of marks) b.text(x, top / 2, t, 9, c);
  b.rect(0.03, a0, 0.22, a1, "rgba(20,28,40,.86)");
  b.rect(0.765, a0, 0.955, a1, "rgba(20,28,40,.86)");
  const step = ((a1 - a0) / 9.4) * r.h, mid = r.y + m * r.h, side = (x0: number, x1: number): Rect => ({ x: r.x + x0 * w, y: r.y + a0 * r.h, w: (x1 - x0) * w, h: (a1 - a0) * r.h });
  tape(P, side(0.03, 0.22), mid, d.kt, step / 5, 5, 10, { x0: r.x + 0.19 * w, x1: r.x + 0.22 * w, tx: r.x + 0.175 * w, an: "rm", h: 9, least: 0 });
  tape(P, side(0.765, 0.975), mid, d.alt, step / 100, 100, 200, { x0: r.x + 0.765 * w, x1: r.x + 0.79 * w, tx: r.x + 0.8 * w, an: "lm", h: n ? 8.5 : 9 });
  // Too slow (red under yellow) and too fast (red) beside the speeds.
  const y = (kt: number) => mid - (kt - d.kt) * (step / 5), fast = Math.min(d.vmo, d.mach > 0.2 ? (d.mmo / d.mach) * d.kt : 999);
  P.clip({ x: r.x + 0.213 * w, y: r.y + a0 * r.h, w: 0.007 * w + 1, h: (a1 - a0) * r.h }, () => {
    P.rect(r.x + 0.213 * w, y(fast) - 900, 0.007 * w, 900, R);
    if (d.ground) return;
    P.rect(r.x + 0.213 * w, y(d.vmin * 1.1), 0.007 * w, 900, Y);
    P.rect(r.x + 0.213 * w, y(d.vmin), 0.007 * w, 900, R);
  });
  readout(P, r.x + 0.02 * w, r.x + 0.2 * w, mid, 9, String(Math.round(d.kt)), n ? 11 : 13);
  readout(P, r.x + 0.775 * w, r.x + 0.975 * w, mid, 9, altText(d.alt), n ? 11 : 13);
  b.text(0.125, a0 - 0.033, String(Math.round(d.selKt)), 8.5, C);
  b.text(0.86, a0 - 0.033, String(Math.round(d.selAlt)), 8.5, C);
  b.text(0.86, a1 + 0.032, "29.92", 8, C);
  b.text(0.125, a1 + 0.032, d.mach > 0.3 ? `M ${d.mach.toFixed(2).slice(1)}` : "", 8, W);
  // Climbing or sinking: a pointer beside the heights.
  const vy = mid - clamp(d.vs / 4000, -1, 1) * ((a1 - a0) / 2) * r.h * 0.9;
  P.line([[r.x + 0.985 * w, mid], [r.x + 0.985 * w, vy]], G, 2.4);
  const [cx, cy, cr] = tall ? [0.5, 0.765, Math.min(0.36 * w, 0.21 * r.h)] : [0.5, 1.06, n ? 78 : 100], [x, yy] = b.p(cx, cy);
  P.clip(r, () => {
    P.disc(x, yy, cr, "#161b22");
    card(P, x, yy, cr, d.hdg, { h: 9, at: cr - 16, tick: [8, 4], half: tall ? 180 : 74 });
    if (d.to) needle(P, x, yy, d.brg - d.hdg, tall ? -cr * 0.7 : 8, cr - (tall ? 24 : 20), 2.6);
    if (tall) jet(P, x, yy, 0.85);
  });
  const y0 = cy - cr / r.h;
  b.rect(cx - 24 / w, y0 - 0.045, cx + 24 / w, y0 + 0.008, "#050608");
  b.frame(cx - 24 / w, y0 - 0.045, cx + 24 / w, y0 + 0.008, W, 1);
  b.text(cx, y0 - 0.018, `${deg3(d.hdg)}°`, 9, W);
  const gs = String(Math.round(d.gs)), air = signed(tat(d), "°C");
  if (n && !tall) {
    for (const [q, v, c] of [[0.81, "110.30", G], [0.88, "118.70", G], [0.95, `GS ${gs}`, M]] as const) b.text(0.02, q, v, 7.5, c, "lm");
    for (const [q, v, c] of [[0.81, windText(d), W], [0.88, air, W], [0.95, ete(d), M]] as const) b.text(0.98, q, v, 7.5, c, "rm");
  } else {
    const ys = tall ? [0.55, 0.59, 0.94] : [0.8, 0.87, 0.94];
    [["NAV1", "110.30", G], ["COM1", "118.70", G], ["GS", gs, M]].forEach(([t, v, c], i) => {
      b.text(0.03, ys[i], t, 7.5, GR, "lm");
      b.text(0.2, ys[i], v, 8.5, c, "lm");
    });
    [windText(d), air, ete(d)].forEach((v, i) => b.text(0.97, ys[i], v, 8.5, i === 2 ? M : W, "rm"));
  }
}

function map(P: Pen, r: Rect, d: ScreenData, title = "MAP", cx = 0.5, cy = 0.68): void {
  const b = new Box(P, r), nm = range(`${title}${Math.round(r.w)}`, d), [x, y] = b.p(cx, cy);
  moving(P, r, d, { x, y, perNm: (0.38 * r.h) / nm, up: d.hdg });
  P.clip(r, () => {
    P.ring(x, y, 0.19 * r.h, "#e1e6ec", 1);
    P.ring(x, y, 0.38 * r.h, "#e1e6ec", 1);
    P.line([[x, y - 0.38 * r.h], [x, y - 0.34 * r.h]], W, 2);
    jet(P, x, y);
  });
  const q = 24 / r.h;
  b.rect(0, 0, 1, q, BAR);
  b.text(0.03, q / 2, title, 8, C, "lm");
  b.text(0.97, q / 2, `${nm} NM`, 8, W, "rm");
  if (r.w > 230) b.text(0.55, q / 2, `GS ${Math.round(d.gs)}  TAS ${Math.round(d.tas)}`, 7.5, W);
}

function gauges(b: Box, d: ScreenData, n: number, y0 = 0.05, h = 0.3, x0 = 0.03, x1 = 0.97): void {
  const prop = d.id === "pc12";
  [prop ? "TRQ" : "N1", "ITT"].forEach((nm, i) => {
    const y = y0 + h * (0.5 + i);
    b.text((x0 + x1) / 2, y - h * 0.45, nm, 7, GR);
    for (let k = 0; k < n; k++) {
      const e = engine(d, k, BURN[d.id]), v = i ? e.itt : prop ? e.tq : e.n1, rr = Math.min(22, (((x1 - x0) * b.w) / n) * 0.4, h * b.h * 0.36), [x, yy] = b.p(x0 + ((k + 0.5) * (x1 - x0)) / n, y);
      gauge(b.P, x, yy, rr, i ? v / 930 : v / 106, i ? String(Math.round(v)) : v.toFixed(1), 8);
    }
  });
}
const DATA = (d: ScreenData): [string, string, string][] => [["FUEL", "4,280", G], ["OIL", "64 PSI", G], ["CABIN", comma(cabinAlt(d)), G], ["FLAPS", flapText(d), d.flaps > 0.5 ? G : W], ["GEAR", gearText(d), d.gear > 0.98 ? G : d.gear < 0.02 ? W : AMB], ["TRIM", "2.1", W]];

function engines(P: Pen, r: Rect, d: ScreenData, n: number): void {
  const b = new Box(P, r);
  b.rect(0, 0, 1, 1, BAR);
  P.rect(r.x, r.y, 1.2, r.h, "#505862");
  P.rect(r.x + r.w - 1.2, r.y, 1.2, r.h, "#505862");
  gauges(b, d, n, 0.02, 0.27);
  rows(b, 0.06, 0.94, 0.62, 0.062, DATA(d));
}

const AERO = ([[0, -0.42], [0.035, -0.25], [0.33, 0.06], [0.33, 0.12], [0.035, 0.05], [0.03, 0.24], [0.13, 0.34], [0.13, 0.38], [0, 0.35]] as [number, number][]);
function systems(P: Pen, r: Rect, d: ScreenData, n: number): void {
  const b = new Box(P, r), q = 24 / r.h, e = engine(d, 0, BURN[d.id]);
  b.rect(0, 0, 1, 1, "#0c0f13");
  b.rect(0, 0, 1, q, "#181d24");
  b.text(0.03, q / 2, "SYSTEMS", 8, C, "lm");
  if (r.w < r.h) {
    gauges(b, d, n, 0.09, 0.2);
    rows(b, 0.08, 0.46, 0.55, 0.05, DATA(d));
    rows(b, 0.56, 0.94, 0.55, 0.05, [["N2", e.n2.toFixed(1), G], ["FF", comma(e.ff), G], ["VIB", "0.2", G], ["APU", "OFF", W], ["HYD", "3000", G], ["DC V", "28.4", G]]);
    b.line([[0.04, 0.52], [0.96, 0.52]], "#464e58");
    b.line([[0.04, 0.84], [0.96, 0.84]], "#464e58");
    b.text(0.5, 0.89, "NO MESSAGES", 8, G);
    return;
  }
  b.text(0.97, q / 2, "FUEL  ·  ELEC  ·  HYD  ·  AIR", 7.5, GR, "rm");
  gauges(b, d, n, 0.09, 0.25, 0.02, 0.4);
  rows(b, 0.04, 0.38, 0.68, 0.07, [["N2 %", e.n2.toFixed(1), G], ["FF PPH", comma(e.ff), G], ["CABIN", comma(cabinAlt(d)), G], ["APU", "OFF", W]]);
  const s = 0.95, out = [...AERO, ...AERO.map(([x, y]) => [-x, y] as [number, number]).reverse()], pts = [...out, out[0]].map(([x, y]) => [0.7 + (x * s * r.h) / r.w, 0.54 + y * s] as const);
  b.line(pts, "#96a0ac", 1.4);
  for (const k of [-1, 1]) {
    b.poly([[0.7 + k * 0.035, 0.42], [0.7 + k * 0.18, 0.58], [0.7 + k * 0.18, 0.61], [0.7 + k * 0.035, 0.54]], "#166e3e");
    b.text(0.7 + k * 0.1, 0.5, "2,140", 8, W);
    // Each main leg and the nose leg: green down, amber on the way, nothing up.
    if (d.gear > 0.02) b.disc(0.7 + k * 0.05, 0.68, 4, d.gear > 0.98 ? G : AMB);
  }
  if (d.gear > 0.02) b.disc(0.7, 0.24, 4, d.gear > 0.98 ? G : AMB);
  b.text(0.7, 0.95, "TOTAL  4,280 LB", 8.5, G);
}

/** A chart of the airport ahead: its runway as it really lies, and the way in. */
function chart(P: Pen, r: Rect, d: ScreenData): void {
  map(P, sub(r, 0, 0, 0.5, 1), d, "NAV");
  const q = sub(r, 0.5, 0, 1, 1), b = new Box(P, q), I = "#2e3642", to = d.to, rw = to?.rw;
  b.rect(0, 0, 1, 1, "#eceae0");
  b.text(0.5, 0.05, to && rw ? `${to.code}   RWY ${rw.id}` : "NO AIRPORT PICKED", 8, I);
  b.line([[0.05, 0.09], [0.95, 0.09]], I, 1);
  if (to && rw) {
    const mid = { lat: (rw.a.lat + rw.b.lat) / 2, lon: (rw.a.lon + rw.b.lon) / 2 }, cos = Math.cos((mid.lat * Math.PI) / 180), nm = d.dist > 20 ? 10 : d.dist > 6 ? 5 : 2.5;
    const [x0, y0] = b.p(0.5, 0.42), k = (0.3 * q.h) / nm, at = (p: { lat: number; lon: number }): [number, number] => [x0 + (p.lon - mid.lon) * 60 * cos * k, y0 - (p.lat - mid.lat) * 60 * k];
    P.clip(sub(q, 0, 0.095, 1, 0.755), () => {
      P.ring(x0, y0, 0.3 * q.h, "#969ea8", 1);
      const A = at(rw.a), B = at(rw.b), l = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1, u = [(A[0] - B[0]) / l, (A[1] - B[1]) / l], far = 0.3 * q.h;
      // The way in to the end it lands on.
      P.poly([A, [A[0] + u[0] * far - u[1] * 9, A[1] + u[1] * far + u[0] * 9], [A[0] + u[0] * far + u[1] * 9, A[1] + u[1] * far - u[0] * 9]], "#aabace");
      if (d.route && d.route.length > 1) P.line([d.pos, ...d.route].map(at), "#d2369f", 2);
      P.line([A, B], I, 5);
      const [px, py] = at(d.pos), t = (d.hdg * Math.PI) / 180, s = Math.sin(t), c = Math.cos(t);
      P.poly([[0, -8], [6, 7], [0, 3], [-6, 7]].map(([a, e]) => [px + a * c - e * s, py + a * s + e * c] as const), "#1660c0");
      P.text(x0, y0 + 0.3 * q.h + 7, `${nm} NM`, 7, I);
    });
    b.text(0.05, 0.81, to.name.slice(0, 26), 7.5, I, "lm");
    b.text(0.05, 0.88, `ELEV ${Math.round(rw.elev)}`, 7, I, "lm");
    b.text(0.95, 0.88, `${comma(rw.ft)} FT`, 7, I, "rm");
    b.text(0.05, 0.94, `DIS ${d.dist.toFixed(1)}`, 7, I, "lm");
    b.text(0.95, 0.94, `ETA ${eta(d)}`, 7, I, "rm");
  }
  b.line([[0.05, 0.76], [0.95, 0.76]], I, 1);
  P.rect(q.x, q.y, 1.5, q.h, "#3c424a");
}

/** The way there, line by line: from, the way still to go, there. */
function plan(P: Pen, r: Rect, d: ScreenData): void {
  const b = new Box(P, r), m = minutes(d);
  b.rect(0, 0, 1, 1, "#101317");
  b.text(0.5, 0.05, "FLIGHT PLAN", 8, C);
  rows(b, 0.06, 0.94, 0.15, 0.085, [[d.from?.code ?? "----", "FROM", G], ["NOW", fl(d.alt), W], ["CRUISE", fl(d.selAlt), M], ["DIS", d.to ? `${d.dist.toFixed(1)} NM` : "---", M], ["ETE", m === null ? "--:--" : eteShort(d), M], ["LOCAL", clock(d.now), W], [d.to?.code ?? "----", eta(d), G]]);
  b.rect(0.06, 0.8, 0.46, 0.92, "#363c43", 2);
  b.text(0.26, 0.86, "INSERT", 7, W);
  b.rect(0.54, 0.8, 0.94, 0.92, "#28603c", 2);
  b.text(0.74, 0.86, "ACTIVATE", 7, W);
}

function monitor(P: Pen, r: Rect, d: ScreenData): void {
  const b = new Box(P, r), rad = Math.PI / 180, a = d.from ?? d.pos, z = d.to ?? d.pos, both = d.to ? { lat: (a.lat + z.lat) / 2, lon: (a.lon + z.lon) / 2 } : d.pos;
  const cos = Math.cos(both.lat * rad), wide = Math.max(Math.abs(a.lon - z.lon) * 60 * cos, 12), high = Math.max(Math.abs(a.lat - z.lat) * 60, 8);
  const perNm = d.to ? Math.min((0.62 * r.w) / wide, (0.5 * r.h) / high) : r.w / 60, [x, y] = b.p(0.5, 0.44);
  const at = moving(P, sub(r, 0, 0, 1, 0.85), { ...d, to: null, ports: [] }, { x, y, perNm, up: 0, at: both, dim: 0.12, friends: false });
  P.clip(r, () => {
    const p = at(d.pos);
    if (d.to) {
      P.line([p, ...(d.route && d.route.length > 1 ? d.route.map(at) : [at(d.to)])], W, 2.4);
      if (d.from) P.line([at(d.from), p], "#ffb43a", 4);
      for (const q of [d.from, d.to]) if (q) {
        const [u, v] = at(q);
        P.disc(u, v, 5, W);
        P.text(u, v + 19, q.name, 13, "rgba(0,0,0,.6)");
        P.text(u, v + 18, q.name, 13, W);
      }
    }
    P.disc(p[0], p[1], 8, "#ffb43a");
  });
  b.rect(0, 0.84, 1, 1, "#0a182c");
  b.text(0.04, 0.92, "PLAYNES", 15, W, "lm");
  const m = minutes(d);
  for (const [q, t, v] of [[0.42, m === null ? "Time now" : "Time to go", m === null ? clock(d.now) : eteShort(d)], [0.62, "Height", `${comma(Math.round(d.alt / 100) * 100)} ft`], [0.86, "Speed", `${Math.round(d.gs * 1.15078)} mph`]] as const) {
    b.text(q, 0.885, t, 8, "#9fb4cc");
    b.text(q, 0.945, v, 12, W);
  }
}

export function jetScreens(id: string): Screen<ScreenData>[] {
  const L = (J as unknown as Record<string, Look>)[id];
  if (!L) return [];
  const cut = (r: Rect): Rect => (L.tall ? { ...r, w: L.tall } : r), F = cut(IN.pfd), mf = cut(IN.mfd), en = cut(IN.eng), n = L.eng, out: Screen<ScreenData>[] = [];
  const fly = L.inset === "left" ? sub(F, 0.36, 0, 1, 1) : L.inset === "right" ? sub(F, 0, 0, 0.6, 1) : L.inset === "engines" ? sub(F, 0, 0, 0.72, 1) : F, whole = (r: Rect): Rect => {
    const x = Math.floor(r.x), y = Math.floor(r.y);
    return { x, y, w: Math.ceil(r.x + r.w) - x, h: Math.ceil(r.y + r.h) - y };
  };
  const r0 = Math.hypot(L.win[2] * L.w, L.win[3] * L.h) + 0.012, bk = (IN.ball.w - 3) / (2 * r0);
  out.push({ r: whole(fly), hz: 15, draw: (P, d) => pfd(P, fly, d, L, F) });
  out.push({ r: IN.ball, hz: 15, draw: (P, d) => horizon(P, IN.ball, IN.ball.x + 109, IN.ball.y + 109, bk, bk, (L.win[3] * L.h) / 17, d.pitch, d.bank, L.win[2] * L.w * 0.26) });
  if (L.inset === "left") {
    const a = sub(F, 0, 0, 0.36, 0.6), z = sub(F, 0, 0.6, 0.36, 1);
    out.push({ r: whole(a), hz: 2, draw: (P, d) => map(P, a, d, "NAV") });
    out.push({ r: whole(z), hz: 1, draw: (P, d) => {
      const b = new Box(P, z);
      b.rect(0, 0, 1, 1, "#0c0f13");
      rows(b, 0.06, 0.94, 0.16, 0.17, [["FPL", d.to ? `${d.from?.code ?? "----"}-${d.to.code}` : "NONE", W], ["DIS", d.to ? `${d.dist.toFixed(d.dist < 100 ? 1 : 0)} NM` : "---", M], ["ETE", ete(d), M], ["XPDR", "1200", G], ["UTC", utc(d.now), W]]);
    } });
  } else if (L.inset === "right") {
    const a = sub(F, 0.6, 0, 1, 1);
    out.push({ r: whole(a), hz: 2, draw: (P, d) => map(P, a, d, "NAV") });
  } else if (L.inset === "engines") {
    const a = sub(F, 0.72, 0, 1, 1);
    out.push({ r: whole(a), hz: 4, draw: (P, d) => engines(P, a, d, n) });
  }
  if (L.tall) out.push({ r: mf, hz: 2, draw: (P, d) => map(P, mf, d) });
  else {
    const cutAt = L.inset === "engines" ? 0.36 : 0.26, a = sub(mf, 0, 0, cutAt, 1), z = sub(mf, cutAt, 0, 1, 1);
    out.push({ r: whole(a), hz: L.inset === "engines" ? 1 : 4, draw: (P, d) => (L.inset === "engines" ? plan(P, a, d) : engines(P, a, d, n)) });
    out.push({ r: whole(z), hz: 2, draw: (P, d) => map(P, z, d) });
  }
  if (L.third) out.push(L.low === "chart" ? { r: en, hz: 1, draw: (P, d) => chart(P, en, d) } : { r: en, hz: 3, draw: (P, d) => systems(P, en, d, n) });
  out.push({ r: IN.stby, hz: 10, draw: (P, d) => standby(P, IN.stby, d) });
  if (L.cdu) {
    const box = whole(sub(IN.cdu, 0.13, 0.04, 0.87, 0.43));
    out.push({ r: box, hz: 1, draw: (P, d) => {
      const b = new Box(P, IN.cdu);
      P.rect(box.x, box.y, box.w, box.h, "#091418");
      for (const [y, t, c] of [[0.09, "ACT FPL  1/1", C], [0.17, d.to ? `${d.from?.code ?? "----"}   ${d.to.code}` : "NO ROUTE", G], [0.25, `${fl(d.alt)}  .${String(Math.round(d.mach * 100)).padStart(2, "0")}`, M], [0.33, `ETA   ${eta(d)}`, W], [0.4, `TIME  ${clock(d.now)}`, W]] as const) b.text(0.5, y, t, 7.5, c);
    } });
  }
  if (L.tab) {
    const box = whole(sub(IN.tab, 0.7, 0, 1, 0.07));
    out.push({ r: box, hz: 1, same: (d) => clock(d.now), draw: (P, d) => {
      P.rect(box.x, box.y, box.w, box.h, "#081222");
      new Box(P, IN.tab).text(0.95, 0.035, clock(d.now), 7.5, W, "rm");
    } });
  }
  // The autopilot's little windows and the three wheel lamps on the panel.
  const show = [(d: ScreenData) => deg3(d.to ? d.brg : d.hdg), (d: ScreenData) => String(Math.round(d.selKt)), (d: ScreenData) => deg3(d.hdg), (d: ScreenData) => String(Math.round(d.selAlt)), (d: ScreenData) => String(Math.round(d.vs / 100) * 100), (d: ScreenData) => deg3(d.to ? d.brg : d.hdg)];
  L.lcd.forEach(([x, y, w, h], i) => {
    const r = whole({ x: x - w / 2, y: y - h / 2, w, h });
    out.push({ r, hz: 4, same: show[i], draw: (P, d) => {
      P.rect(r.x, r.y, r.w, r.h, "#060708");
      P.text(x, y, show[i](d), h * 0.78, AMB);
    } });
  });
  const [gx, gy] = L.gear, k = L.k, lamp = whole({ x: gx - 0.0132 * k, y: gy - 0.0452 * k, w: 0.0264 * k, h: 0.0145 * k });
  out.push({ r: lamp, hz: 4, same: gearText, draw: (P, d) => {
    P.rect(lamp.x, lamp.y, lamp.w, lamp.h, "#101113");
    for (const [a, e] of [[0, 0.041], [-0.009, 0.034], [0.009, 0.034]]) P.disc(gx + a * k, gy - e * k, 0.003 * k, d.gear > 0.98 ? "#2fd467" : d.gear < 0.02 ? "#1c2a20" : "#e0402c");
  } });
  out.push({ r: IN.monitor, hz: 0.5, draw: (P, d) => monitor(P, IN.monitor, d) });
  return out;
}
