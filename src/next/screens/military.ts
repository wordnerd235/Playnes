// Live cockpit screens (Test3): Chinook, Osprey, F-16, Blackbird. Places and shapes as their painters have them
// (scripts/next/paint_ch47.py, paint_v22.py, paint_f16.py, paint_sr71.py and the IN tables of their builders).
import { aoa, clock, comma, engine, ete, eteShort, gearText, minutes, nm, signed, tat, utc, windText, type ScreenData } from "./data.ts";
import { AMB, Box, C, G, GR, M, Pen, R, W, Y, card, clamp, deg3, dial, dialAt, horizon, needle, type Horizon, type Rect, type Screen } from "./kit.ts";
import { moving, range } from "./map.ts";
import { altText, halfRose, readout } from "./parts.ts";

const RAD = Math.PI / 180;
const at0 = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
/** The marks at 0, 10, 20, 30, 45 and 60 degrees of bank round a ball, and the pointer that shows it. */
function bankMarks(P: Pen, x: number, y: number, r: number, bank: number, len = 7): void {
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const s = Math.sin(a * RAD), c = Math.cos(a * RAD), q = r + (a % 30 ? len : len + 4);
    P.line([[x + s * r, y - c * r], [x + s * q, y - c * q]], W, 1.8);
  }
  const b = clamp(-bank, -65, 65) * RAD, s = Math.sin(b), c = Math.cos(b), q = r - 1, p = r + 7;
  P.poly([[x + s * q, y - c * q], [x + s * p - c * 4, y - c * p - s * 4], [x + s * p + c * 4, y - c * p + s * 4]], Y);
}
/** Marks sliding by at the edge (the figure itself is in its box). */
function ticks(P: Pen, x0: number, x1: number, y0: number, y1: number, mid: number, v: number, step: number, gap: number): void {
  for (let k = Math.ceil((v - ((y1 - mid) / gap) * step) / step); k * step < v + ((mid - y0) / gap) * step; k++) P.line([[x0, mid - (k * step - v) * (gap / step)], [x1, mid - (k * step - v) * (gap / step)]], GR, 1);
}
const wp = (d: ScreenData): string => (d.to ? nm(d.dist) : "---");
const rotor = (d: ScreenData): number => (d.nac < 5 ? 84 : 100);
const ralt = (d: ScreenData): string => (d.agl < 5000 ? String(Math.round(d.agl / 5) * 5) : "----");

export function ch47(): Screen<ScreenData>[] {
  const pfd = at0(0, 0, 240, 312), map = at0(242, 0, 240, 312), eng = at0(484, 0, 240, 312), ball = at0(726, 0, 200, 200), sfd = at0(728, 202, 108, 108), unit = at0(928, 0, 140, 200), glass = at0(928 + 17, 8, 106, 72);
  return [
    { r: glass, hz: 1, draw: (P, d) => {
      const b = new Box(P, unit);
      P.rect(glass.x, glass.y, glass.w, glass.h, "#07120c");
      [["FPLN  1/3", G], [d.to ? `TO ${d.to.code} ${nm(d.dist)}` : "NO ROUTE", G], [d.to ? `BRG ${deg3(d.brg)}°` : `HDG ${deg3(d.hdg)}°`, C], [`GS ${Math.round(d.gs)} ETE ${eteShort(d)}`, G]].forEach(([t, c], k) => b.text(0.16, 0.09 + k * 0.075, t, 7, c, "lm"));
    } },
    { r: pfd, hz: 15, draw: (P, d) => {
      const b = new Box(P, pfd), [cx, cy] = b.p(0.5, 0.5 - 0.045 / 0.26), e = engine(d);
      b.rect(0, 0, 1, 1, "#06080b");
      P.disc(cx, cy, 94, "#1e2228");
      P.disc(cx, cy, 90, "#040507");
      bankMarks(P, cx, cy, 92, d.bank);
      for (const [x0, x1] of [[0.01, 0.1], [0.9, 0.99]]) b.rect(x0, 0.1, x1, 0.56, "#141a22", 2);
      ticks(P, 0.02 * 240, 0.045 * 240, 32, 172, 0.33 * 312, d.kt, 10, 13);
      ticks(P, 0.91 * 240, 0.935 * 240, 32, 172, 0.33 * 312, d.alt, 100, 13);
      for (const [x, v] of [[0.085, String(Math.round(d.kt))], [0.915, altText(d.alt)]] as const) readout(P, (x - 0.085) * 240, (x + 0.085) * 240, 0.33 * 312, 9.4, v, [13, 13, 13, 13, 11, 9][v.length] ?? 8, G, 2);
      const hold = d.ap ? G : W;
      for (const [x, y, t, c] of [[0.1, 0.03, `${Math.round(d.selKt)} K`, G], [0.9, 0.03, String(Math.round(d.selAlt)), M], [0.07, 0.665, "ALT", hold], [0.2, 0.665, "HDG", hold], [0.93, 0.665, "FD", d.to ? C : GR]] as const) b.text(x, y, t, 8.5, c);
      const [x, y] = b.p(0.5, 0.98);
      P.clip(pfd, () => halfRose(P, x, y, 72, d, { h: 10, tick: [9, 4], at: 54, tip: 48 }));
      for (const [q, t, v] of [[0.84, "GS", String(Math.round(d.gs))], [0.93, "WP", wp(d)]] as const) { b.text(0.03, q, t, 7, GR, "lm"); b.text(0.12, q, v, 10, C, "lm"); }
      for (const [q, t, v] of [[0.84, "RALT", ralt(d)], [0.93, "TQ", String(Math.round(e.tq))]] as const) { b.text(0.97, q, v, 10, G, "rm"); b.text(0.84, q, t, 7, GR, "rm"); }
    } },
    ballScreen(ball, 0.068, 0.11),
    { r: map, hz: 2, draw: (P, d) => {
      const b = new Box(P, map), [x, y] = b.p(0.5, 0.62), n = range("ch47", d, 2);
      moving(P, map, d, { x, y, perNm: 100 / n, up: 0, text: 9 });
      P.ring(x, y, 50, "#eaeef2", 1.3);
      P.ring(x, y, 100, "#eaeef2", 1.3);
      turned(P, x, y, d.hdg, () => {
        P.poly([[-3, -14], [3, -14], [4, 12], [-4, 12]], W);
        for (const q of [-13, 12]) P.ring(0, q, 10, W, 1.4);
      });
      bars(b, d, ["MAP", "FPLN", `${n} NM`, "TERR", "NORTH"], [0.12, 0.32, 0.52, 0.72, 0.9]);
    } },
    { r: eng, hz: 4, draw: (P, d) => {
      const b = new Box(P, eng);
      b.rect(0, 0, 1, 1, "#07090c");
      b.text(0.5, 0.035, "ENGINE", 9, C);
      (["TQ %", "PTIT", "N1 %"] as const).forEach((t, i) => {
        const x0 = 0.08 + i * 0.31;
        b.text(x0 + 0.11, 0.09, t, 8, W);
        for (const k of [0, 1]) {
          const e = engine(d, k), v = [e.tq, e.itt + 60, e.n1][i], f = clamp(v / [115, 960, 108][i], 0, 1), a = x0 + k * 0.13;
          b.rect(a, 0.13, a + 0.09, 0.5, "#1a1f26", 1);
          b.rect(a, 0.5 - 0.37 * f, a + 0.09, 0.5, "#38d06c", 1);
          b.line([[a - 0.01, 0.175], [a + 0.1, 0.175]], R, 2.4);
          b.line([[a - 0.01, 0.21], [a + 0.1, 0.21]], Y, 1.6);
          b.text(a + 0.045, 0.53, String(Math.round(v)), 8, G);
        }
      });
      const [x, y] = b.p(0.5, 0.72), t = 330 * RAD;
      P.arc(x, y, 41, 150, 390, "#3c424a", 6);
      P.arc(x, y, 41, 300, 350, G, 6);
      P.arc(x, y, 41, 372, 390, R, 6);
      P.line([[x, y], [x + Math.cos(t) * 32, y + Math.sin(t) * 32]], W, 2.6);
      P.text(x, y + 20, "NR 100", 9, G);
      [["FUEL", "4820"], ["XMSN", "88°"], ["OIL 1", "52"], ["OIL 2", "51"]].forEach(([n, v], i) => {
        const q = 0.05 + (i % 2) * 0.5, z = 0.9 + (i >> 1) * 0.055;
        b.text(q, z, n, 7, GR, "lm");
        b.text(q + 0.24, z, v, 9, G, "lm");
      });
    } },
    { r: sfd, hz: 8, draw: (P, d) => {
      const b = new Box(P, sfd), [x, y] = b.p(0.5, 0.5 - 0.006 / 0.092), m = y;
      b.rect(0, 0, 1, 1, "#06080b");
      P.disc(x, y, 34, "#282d34");
      for (const [x0, x1] of [[0.02, 0.17], [0.83, 0.98]]) b.rect(x0, 0.12, x1, 0.76, "#181e26", 2);
      ticks(P, sfd.x + 0.04 * 108, sfd.x + 0.08 * 108, sfd.y + 14, sfd.y + 81, m, d.kt, 10, 8);
      ticks(P, sfd.x + 0.85 * 108, sfd.x + 0.89 * 108, sfd.y + 14, sfd.y + 81, m, d.alt, 100, 8);
      P.rect(sfd.x, m - 6, 0.19 * 108, 12, "#000000");
      P.text(sfd.x + 0.095 * 108, m, String(Math.round(d.kt)), 7.5, G);
      P.rect(sfd.x + 0.81 * 108, m - 6, 0.19 * 108, 12, "#000000");
      P.text(sfd.x + 0.905 * 108, m, altText(d.alt), d.alt < 995 ? 7 : d.alt < 9990 ? 6 : 5, G);
      b.text(0.5, 0.92, `HDG ${deg3(d.hdg)}`, 9, W);
    } },
  ];
}
/** The round ball behind the attitude window: `per5` of its width for every 5 degrees. */
function ballScreen(r: Rect, per5: number, half: number, look?: Horizon): Screen<ScreenData> {
  return { r, hz: 15, draw: (P, d) => horizon(P, r, r.x + r.w / 2, r.y + r.h / 2, (r.w - 3) * 5, (r.h - 3) * 5, per5 / 25, d.pitch, d.bank, half / 5, look) };
}
function turned(P: Pen, x: number, y: number, deg: number, draw: () => void): void {
  P.c.save();
  P.c.translate(x, y);
  P.c.rotate(deg * RAD);
  draw();
  P.c.restore();
}
/** The lines of words over and under a map. */
function bars(b: Box, d: ScreenData, top: string[], xs: number[], bg = "#080b0e"): void {
  b.rect(0, 0, 1, 0.075, bg);
  b.rect(0, 0.925, 1, 1, bg);
  top.forEach((t, i) => b.text(xs[i], 0.037, t, 8, C));
  b.text(0.14, 0.962, `GS ${Math.round(d.gs)}`, 9, G);
  b.text(0.5, 0.962, d.to ? `DTG ${nm(d.dist)} NM` : "NO ROUTE", 9, G);
  b.text(0.86, 0.962, `ETE ${eteShort(d)}`, 9, G);
}

const NAVY = "#0e0d1c";
export function v22(): Screen<ScreenData>[] {
  const pfd = at0(0, 0, 274, 312), map = at0(276, 0, 274, 312), eng = at0(552, 0, 274, 312), ball = at0(828, 0, 200, 200), sfd = at0(828, 202, 108, 108), cdu = at0(938, 202, 126, 110), sys = at0(514, 654, 240, 240), strip = at0(1383, 5, 78, 9);
  return [
    { r: pfd, hz: 15, draw: (P, d) => {
      const b = new Box(P, pfd), [cx, cy] = b.p(0.5, 0.34), e = engine(d);
      b.rect(0, 0, 1, 1, NAVY);
      P.disc(cx, cy, 99, "#343250");
      P.disc(cx, cy, 95, "#040509");
      bankMarks(P, cx, cy, 97, d.bank, 6);
      ticks(P, 0.02 * 274, 0.05 * 274, 32, 181, cy, d.kt, 10, 14);
      ticks(P, 0.95 * 274, 0.98 * 274, 32, 181, cy, d.alt, 100, 14);
      for (const [x, v] of [[0.08, String(Math.round(d.kt))], [0.92, altText(d.alt)]] as const) readout(P, (x - 0.08) * 274, (x + 0.08) * 274, cy, 9.4, v, [12, 12, 12, 12, 11, 9.5][v.length] ?? 8, G, 2);
      for (const [x, y, t, c] of [[0.1, 0.03, "KCAS", GR], [0.9, 0.03, "BARO", GR], [0.07, 0.69, "ATT", G], [0.92, 0.69, "HDG", G]] as const) b.text(x, y, t, 8.5, c);
      const [x, y] = b.p(0.5, 0.985);
      P.clip(pfd, () => {
        P.disc(x, y, 78, "#22203a");
        card(P, x, y, 78, d.hdg, { h: 10, at: 60, tick: [9, 4], half: 72 });
        if (d.to) needle(P, x, y, d.brg - d.hdg, 6, 54, 2.6);
        P.poly([[x, y - 80], [x - 6, y - 90], [x + 6, y - 90]], Y);
      });
      for (const [q, t, v] of [[0.78, "GS", String(Math.round(d.gs))], [0.86, "WP", wp(d)], [0.94, "NAC", `${Math.round(d.nac)}°`]] as const) { b.text(0.03, q, t, 7, GR, "lm"); b.text(0.13, q, v, 10, C, "lm"); }
      for (const [q, t, v] of [[0.78, "RALT", ralt(d)], [0.86, "TQ", String(Math.round(e.tq))], [0.94, "VSI", signed(Math.round(d.vs / 50) * 50)]] as const) { b.text(0.97, q, v, 10, G, "rm"); b.text(0.81, q, t, 7, GR, "rm"); }
    } },
    ballScreen(ball, 0.068, 0.11),
    { r: map, hz: 2, draw: (P, d) => {
      const b = new Box(P, map), [x, y] = b.p(0.5, 0.74), n = range("v22", d, 5), ink = "#ecEEf4";
      moving(P, map, d, { x, y, perNm: 170 / n, up: d.trk, text: 9 });
      for (const q of [60, 115, 170]) P.arc(x, y, q, 215, 325, ink, 1.6);
      for (const a of [215, 325]) P.line([[x, y], [x + Math.cos(a * RAD) * 170, y + Math.sin(a * RAD) * 170]], ink, 1.2);
      turned(P, x, y, d.hdg - d.trk, () => {
        P.poly([[-2.5, -12], [2.5, -12], [3, 14], [-3, 14]], W);
        P.rect(-14, -4, 28, 4, W);
        P.rect(-6, 11, 12, 3, W);
      });
      bars(b, d, ["MAP", "FPLN", `${n} NM`, "TERR", `TRK ${deg3(d.trk)}`], [0.1, 0.27, 0.45, 0.63, 0.86], NAVY);
    } },
    { r: eng, hz: 6, draw: (P, d) => {
      const b = new Box(P, eng), K = "#e6e8ee";
      b.rect(0, 0, 1, 1, NAVY);
      b.text(0.5, 0.035, "NACELLE / ENGINE", 9, C);
      b.rect(0.46, 0.14, 0.54, 0.5, K, 5);
      b.rect(0.18, 0.22, 0.82, 0.27, K, 2);
      b.rect(0.36, 0.47, 0.64, 0.5, K, 2);
      // Each nacelle as seen from above: long lying forward, just a round end standing up.
      const c = Math.cos(clamp(d.nac, 0, 90) * RAD), wide = 0.13 * 274;
      for (const q of [0.18, 0.82]) {
        const [x, y] = b.p(q, 0.245), half = Math.max(0.035 * 274, 0.095 * 312 * c);
        P.rect(x - 0.035 * 274, y - half, 0.07 * 274, 2 * half * (0.6 + 0.4 * c), "#e8953a", 2);
        P.c.save();
        P.c.translate(x, y - half * c);
        P.c.scale(1, Math.max(0.04, 1 - c));
        P.ring(0, 0, wide, K, 2.2);
        P.c.restore();
        P.line([[x - wide, y - half * c], [x + wide, y - half * c]], K, 2.2);
        b.rect(q - 0.075, 0.41, q + 0.075, 0.465, "#000000", 2);
        b.frame(q - 0.075, 0.41, q + 0.075, 0.465, W, 1, 2);
        b.text(q, 0.4375, `${Math.round(d.nac)}°`, 10, G);
      }
      b.text(0.5, 0.1, `NR ${rotor(d)}%`, 10, G);
      const e = [engine(d, 0), engine(d, 1)], rows: [string, string[], number][] = [["TQ %", e.map((q) => String(Math.round(q.tq))), e[0].tq / 110], ["MGT", e.map((q) => String(Math.round(q.itt + 40))), (e[0].itt + 40) / 900], ["NG %", e.map((q) => String(Math.round(q.n2))), e[0].n2 / 105], ["OIL", ["54", "55"], 0.5]];
      rows.forEach(([t, v, w], k) => {
        const y = 0.58 + k * 0.095;
        b.text(0.5, y, t, 8, W);
        for (const x0 of [0.13, 0.61]) {
          b.rect(x0, y - 0.022, x0 + 0.26, y + 0.022, "#34324c", 1);
          b.rect(x0, y - 0.022, x0 + 0.26 * clamp(w, 0, 1), y + 0.022, "#38d06c", 1);
          b.line([[x0 + 0.235, y - 0.03], [x0 + 0.235, y + 0.03]], R, 2);
        }
        b.text(0.06, y, v[0], 9, G);
        b.text(0.94, y, v[1], 9, G);
      });
      b.text(0.06, 0.965, "FUEL 9 840 LB", 9, C, "lm");
      b.text(0.94, 0.965, "XMSN OK", 9, G, "rm");
    } },
    { r: sfd, hz: 8, draw: (P, d) => {
      const b = new Box(P, sfd), [x, y] = b.p(0.5, 0.435);
      b.rect(0, 0, 1, 1, "#081434");
      P.disc(x, y, 34, "#28345a");
      ticks(P, sfd.x + 0.04 * 108, sfd.x + 0.08 * 108, sfd.y + 12, sfd.y + 82, y, d.kt, 10, 9);
      ticks(P, sfd.x + 0.92 * 108, sfd.x + 0.96 * 108, sfd.y + 12, sfd.y + 82, y, d.alt, 100, 9);
      b.rect(0, 0.385, 0.18, 0.485, "#000000", 1);
      b.text(0.09, 0.435, String(Math.round(d.kt)), 8, G);
      b.rect(0.8, 0.385, 1, 0.485, "#000000", 1);
      b.text(0.9, 0.435, altText(d.alt), d.alt < 995 ? 7 : d.alt < 9990 ? 6 : 5, G);
      b.text(0.5, 0.92, `HDG ${deg3(d.hdg)}`, 9, W);
    } },
    { r: cdu, hz: 1, draw: (P, d) => {
      const b = new Box(P, cdu);
      b.rect(0, 0, 1, 1, "#061610");
      b.frame(0.33, 0.435, 0.67, 0.585, "#2fbf74", 1.4, 2);
      b.text(0.5, 0.51, d.to?.code ?? "NO WP", 8, G);
      ["CNI 1/4", "V 118.70", "U 243.0", "", utc(d.now) + "Z", "IFF 1200"].forEach((t, k) => t && b.text(0.05, 0.12 + k * 0.13, t, 7.5, G, "lm"));
      ["GPS", d.to ? `${nm(d.dist)} NM` : "--- NM", d.to ? `${deg3(d.brg)}°` : "---°", "", `ETE ${eteShort(d)}`, windText(d)].forEach((t, k) => t && b.text(0.95, 0.12 + k * 0.13, t, 7.5, C, "rm"));
    } },
    // The strip on the glareshield: speed, heading and height now, the rotors' angle.
    { r: strip, hz: 4, draw: (P, d) => {
      P.rect(strip.x, strip.y, strip.w, strip.h, "#06081a");
      for (const [x, t] of [[0.345, String(Math.round(d.kt))], [0.425, deg3(d.hdg)], [0.51, altText(d.alt)], [0.59, `${Math.round(d.nac)}°`], [0.655, d.ap ? "AP" : "MAN"]] as const) P.text(1322 + x * 200, 0.22 * 42, t, 5.4, "#96beff");
    } },
    { r: sys, hz: 2, draw: (P, d) => {
      const b = new Box(P, sys), e = [engine(d, 0), engine(d, 1)];
      b.rect(0, 0, 1, 1, "#12224e");
      b.text(0.5, 0.05, "SYSTEM STATUS", 9, W);
      ["FUEL", "9840", "L 4910", "R 4930", "", "HYD 1", "HYD 2", "HYD 3", "", "ELEC", "APU"].forEach((t, k) => b.text(0.05, 0.14 + k * 0.07, t, 7.5, G, "lm"));
      // The engines' row is live; gearboxes warm up a little with the power.
      const v = (i: number, j: number): number => (j === 0 ? [e[0].tq, e[0].n1, e[1].n1, e[1].tq][i] : 58 + ((i * 7 + j * 13) % 20) + d.power * 14);
      for (let j = 0; j < 5; j++) [0.115, 0.085, 0.085, 0.115].forEach((w, i) => {
        const x0 = [0.36, 0.5, 0.61, 0.72][i], y0 = 0.15 + j * 0.15;
        b.rect(x0, y0, x0 + w, y0 + 0.09, "#0e1838", 1);
        b.frame(x0, y0, x0 + w, y0 + 0.09, (i + j) % 3 ? "#f0a23a" : G, 1.8, 1);
        b.text(x0 + w / 2, y0 + 0.045, String(Math.round(v(i, j))), 7.5, W);
      });
      b.line([[0.41, 0.24], [0.41, 0.9], [0.78, 0.9], [0.78, 0.24]], "#78a0dc", 1.2);
      ["ENG", "PRGB", "TAGB", "MWGB", "ICDS"].forEach((t, j) => b.text(0.92, 0.195 + j * 0.15, t, 7.5, C));
    } },
  ];
}

export function f16(): Screen<ScreenData>[] {
  const fcr = at0(0, 0, 256, 256), hsd = at0(258, 0, 256, 256), ehsi = at0(516, 0, 200, 200), ded = at0(718, 0, 230, 84), rwr = at0(718, 88, 112, 112), panel = at0(0, 260, 512, 464), ball = at0(254, 728, 160, 160);
  const g = "#46eb82", U = (u: number) => panel.x + (0.5 - u / 0.74) * panel.w, V = (v: number) => panel.y + ((0.2 - v) / 0.67) * panel.h, PX = panel.w / 0.74, SUB = "#34383d", lamps = at0(Math.floor(U(0.329) - 7), Math.floor(V(-0.228) - 7), Math.ceil(0.048 * PX) + 14, Math.ceil(0.026 * PX) + 14);
  /** The panel's round dials: 31 marks from the top, round to the upper left. */
  const round = (u: number, v: number, rad: number, name: string, hz: number, f: (d: ScreenData) => number, text?: (d: ScreenData) => string, whole = false): Screen<ScreenData> => {
    const x = U(u), y = V(v), r = rad * PX, box = dialAt(x, y, r), span = whole ? 360 : 306;
    return { round: true, r: box, hz, draw: (P, d) => {
      P.rect(box.x, box.y, box.w, box.h, SUB);
      P.disc(x, y, r * 1.16, "#16181a");
      P.disc(x, y, r, "#090a0b");
      const n = whole ? 50 : 30;
      for (let k = 0; k <= n; k++) {
        const q = (-90 + (span * k) / n) * RAD, big = k % 5 === 0, c = Math.cos(q), s = Math.sin(q), m = big ? 0.7 : 0.8;
        P.line([[x + c * r * 0.92, y + s * r * 0.92], [x + c * r * m, y + s * r * m]], W, big ? 1.5 : 0.9);
      }
      P.text(x, y + r * 0.42, name, r * 0.24, W);
      if (text) {
        P.rect(x - r * 0.5, y - r * 0.52, r, r * 0.32, "#040506");
        P.text(x, y - r * 0.36, text(d), r * 0.24, AMB);
      }
      const q = (-90 + span * clamp(f(d), 0, 1)) * RAD, c = Math.cos(q), s = Math.sin(q);
      P.line([[x - c * r * 0.2, y - s * r * 0.2], [x + c * r * 0.72, y + s * r * 0.72]], W, Math.max(1.6, r * 0.09));
      P.disc(x, y, r * 0.12, "#969aa0");
    } };
  };
  const upright = (u: number, name: "AOA" | "VVI"): Screen<ScreenData> => {
    const x0 = U(u + 0.009), x1 = U(u - 0.009), y0 = V(-0.0275), y1 = V(-0.1), box = at0(Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0) + 1, Math.ceil(y1 - y0));
    const L: [number, string][] = name === "AOA" ? [[20, "20"], [15, "15"], [11, "11"], [5, "5"], [0, "0"]] : [[6, "6"], [3, "3"], [0, "0"], [-3, "3"], [-6, "6"]];
    return { r: box, hz: 8, draw: (P, d) => {
      P.rect(box.x, box.y, box.w, box.h, "#090a0b");
      for (let k = 0; k < 17; k++) P.line([[U(u - 0.008), V(-0.028 - k * 0.0042)], [U(u - (k % 4 ? 0.003 : -0.001)), V(-0.028 - k * 0.0042)]], W, 1);
      L.forEach(([, t], k) => P.text(U(u + 0.0045), V(-0.03 - k * 0.0165), t, 5.4, W));
      if (name === "AOA") [R, Y, "#2fd467"].forEach((c, k) => P.rect(U(u - 0.0068), V(-0.045 - k * 0.012), 0.002 * PX, 0.011 * PX, c));
      const v = clamp(name === "AOA" ? aoa(d) : d.vs / 1000, L[4][0], L[0][0]), i = Math.max(0, Math.min(3, L.findIndex(([q]) => v >= q) - 1)), f = i + (L[i][0] - v) / (L[i][0] - L[i + 1][0]), y = V(-0.03 - f * 0.0165);
      P.rect(x0, y - 1.2, x1 - x0, 2.4, "#ffb02a");
    } };
  };
  return [
    ballScreen(ball, 0.068, 0.11),
    { r: fcr, hz: 4, draw: (P, d) => {
      // The radar: a beam sweeping to and fro, and friends flying ahead of you. (Nobody ahead: an empty scope.)
      const b = new Box(P, fcr), cx = 128, cy = 0.945 * 256, t = d.now.getTime() / 1000, sweep = 55 * Math.sin(t * 1.4), way = Math.cos(t * 1.4) > 0 ? 1 : -1;
      b.rect(0, 0, 1, 1, "#060d0a");
      P.clip(fcr, () => {
        for (const r of [60, 118, 176, 222]) P.arc(cx, cy, r, 212, 328, "#227a46", 1.4);
        for (const a of [-55, -28, 0, 28, 55]) P.line([[cx, cy], [cx + Math.sin(a * RAD) * 224, cy - Math.cos(a * RAD) * 224]], "#185834", 1.2);
        for (let k = 15; k >= 0; k--) {
          const a = (sweep - way * k * 1.5) * RAD;
          P.line([[cx, cy], [cx + Math.sin(a) * 222, cy - Math.cos(a) * 222]], `rgba(70,235,130,${(1 - k / 16) * 0.45})`, 5);
        }
        for (const f of d.friends) {
          const n = 60 * (f.lat - d.pos.lat), e = 60 * (f.lon - d.pos.lon) * Math.cos(d.pos.lat * RAD), far = Math.hypot(n, e), a = ((Math.atan2(e, n) / RAD - d.hdg + 540) % 360) - 180;
          if (far > 40 || Math.abs(a) > 58) continue;
          const x = cx + Math.sin(a * RAD) * (far / 40) * 222, y = cy - Math.cos(a * RAD) * (far / 40) * 222, h = (f.heading - d.hdg) * RAD;
          P.rect(x - 4.5, y - 3.5, 9, 7, g);
          P.line([[x, y], [x + Math.sin(h) * 17, y - Math.cos(h) * 17]], g, 1.6);
          P.text(x, y + 11, String(Math.round(f.alt / 1000)), 8, g);
        }
      });
      b.line([[0.5, 0.45], [0.5, 0.55]], W, 1.4);
      b.line([[0.45, 0.5], [0.55, 0.5]], W, 1.4);
      for (const [x, s] of [[0.14, "CRM"], [0.32, "RWS"], [0.5, "NORM"], [0.7, "OVRD"], [0.88, "CNTL"]] as const) b.text(x, 0.045, s, 11, g);
      b.rect(0.26, 0.925, 0.4, 0.985, g);
      for (const [x, s] of [[0.13, "SWAP"], [0.33, "FCR"], [0.67, "SMS"], [0.88, "DCLT"]] as const) b.text(x, 0.955, s, 11, s === "FCR" ? "#060d0a" : g);
      [["40", 0.3, 13], ["A6", 0.46, 11], ["4B", 0.6, 11]].forEach(([s, y, h]) => b.text(0.05, y as number, s as string, h as number, g, "lm"));
    } },
    { r: hsd, hz: 3, draw: (P, d) => {
      const b = new Box(P, hsd), [x, y] = b.p(0.5, 0.6), n = range("f16", d, 10);
      moving(P, hsd, d, { x, y, perNm: 112 / n, up: d.hdg, text: 9 });
      P.ring(x, y, 58, "#e8ecf0", 1.3);
      P.ring(x, y, 112, "#e8ecf0", 1.3);
      P.poly([[0, -13], [3, -3], [12, 6], [3, 5], [5, 11], [-5, 11], [-3, 5], [-12, 6], [-3, -3]].map(([a, c]) => [x + a, y + c] as const), W);
      b.rect(0, 0, 1, 0.085, "#080b0e");
      b.rect(0, 0.915, 1, 1, "#080b0e");
      for (const [q, t] of [[0.13, "HSD"], [0.33, "DEP"], [0.55, "CPL"], [0.84, `FZ ${n}`]] as const) b.text(q, 0.042, t, 11, C);
      for (const [q, t] of [[0.13, "SWAP"], [0.33, "HSD"], [0.67, "TGP"], [0.88, "DCLT"]] as const) b.text(q, 0.958, t, 11, C);
    } },
    { r: ehsi, hz: 10, draw: (P, d) => {
      const b = new Box(P, ehsi), [x, y] = b.p(0.5, 0.53);
      b.rect(0, 0, 1, 1, "#070a0d");
      card(P, x, y, 74, d.hdg, { h: 12, at: 52, tick: [11, 6] });
      if (d.to) needle(P, x, y, d.brg - d.hdg, -40, 48, 3.4);
      P.poly([[0, -9], [2, 0], [9, 4], [2, 4], [0, 10], [-2, 4], [-9, 4], [-2, 0]].map(([a, c]) => [x + a, y + c] as const), Y);
      P.poly([[x, y - 74], [x - 6, y - 86], [x + 6, y - 86]], W);
      b.text(0.12, 0.06, d.to ? nm(d.dist) : "---", 12, G);
      b.text(0.88, 0.06, deg3(d.hdg), 12, G);
      b.text(0.12, 0.95, "NAV", 11, C);
      b.text(0.86, 0.95, eteShort(d), 11, C);
    } },
    { r: ded, hz: 2, draw: (P, d) => {
      const b = new Box(P, ded);
      b.rect(0, 0, 1, 1, "#08100b");
      ["UHF 243.00  STPT " + (d.to?.code ?? "---"), `VHF 121.50   ${clock(d.now)}`, `M ${d.mach.toFixed(2)}   ALOW  500`].forEach((t, i) => b.text(0.05, 0.2 + 0.3 * i, t, 14, g, "lm"));
    } },
    { r: rwr, hz: 2, draw: (P, d) => {
      const b = new Box(P, rwr), [x, y] = b.p(0.5, 0.5);
      b.rect(0, 0, 1, 1, "#060e09");
      for (const q of [14, 30, 48]) P.ring(x, y, q, "#288c4e", 1.4);
      b.line([[0.5, 0.06], [0.5, 0.94]], "#288c4e", 1.2);
      b.line([[0.06, 0.5], [0.94, 0.5]], "#288c4e", 1.2);
      // Friends near you, all round (inner ring = close).
      for (const f of d.friends) {
        const n = 60 * (f.lat - d.pos.lat), e = 60 * (f.lon - d.pos.lon) * Math.cos(d.pos.lat * RAD), far = Math.hypot(n, e), a = Math.atan2(e, n) - d.hdg * RAD;
        if (far < 30) P.text(x + Math.sin(a) * (10 + far * 1.2), y - Math.cos(a) * (10 + far * 1.2), "F", 11, g);
      }
    } },
    round(0.0585, 0.034, 0.031, "KTS", 8, (d) => d.kt / 850, (d) => String(Math.round(d.kt))),
    round(-0.0585, 0.034, 0.031, "ALT", 8, (d) => (((d.alt % 1000) + 1000) % 1000) / 1000, (d) => altText(d.alt), true),
    round(-0.336, 0.062 - 0.0535, 0.0215, "NOZ", 3, (d) => (d.burner ? 0.35 + (d.power - 0.9) * 5 : d.power < 0.15 ? 0.85 : 0.1)),
    round(-0.336, 0.062 - 0.107, 0.0215, "RPM", 4, (d) => engine(d).n2 / 105),
    round(-0.336, 0.062 - 0.1605, 0.0215, "FTIT", 4, (d) => (engine(d).itt + 130) / 1100),
    // The three wheel lamps: green down and locked, red on the way, dark when away.
    { r: lamps, hz: 4, same: gearText, draw: (P, d) => {
      P.rect(lamps.x, lamps.y, lamps.w, lamps.h, SUB);
      for (const [a, c] of [[0, 0.072], [-0.024, 0.046], [0.024, 0.046]]) P.disc(U(0.305 + a), V(-0.3 + c), 5.5, d.gear > 0.98 ? "#2fd467" : d.gear < 0.02 ? "#1c2620" : "#e0402c");
    } },
    upright(0.0815, "AOA"),
    upright(-0.0815, "VVI"),
  ];
}

/** The Blackbird: grey sky over black ground, as its own attitude display has it. */
const GREY: Horizon = { sky: ["#8f979d", "#c4cace"], ground: ["#18191b", "#0d0e0f"], ink: "#d8dcde" };
export function sr71(): Screen<ScreenData>[] {
  const panel = at0(0, 0, 1024, 588), rso = at0(0, 590, 700, 430), ball = at0(1532, 382, 200, 200), K = 1024 / 0.94 / 745, PXM = 1024 / 0.94, SUB = "#282b2e", PN = "#323639";
  const at = (px: number, py: number): [number, number] => [panel.x + (0.5 - (475 - px) / 745 / 0.94) * 1024, panel.y + ((0.315 - (560 - py) / 745) / 0.54) * 588];
  const one = (px: number, py: number, dd: number, name: string, hz: number, f: (d: ScreenData) => number, o: { n?: number; lo?: number; hi?: number; nums?: string[]; bg?: string } = {}): Screen<ScreenData> => {
    const [x, y] = at(px, py), r = (dd / 2) * K;
    return { round: true, r: dialAt(x, y, r), hz, draw: (P, d) => dial(P, x, y, r, name, clamp(f(d), 0, 1), { ...o, bg: o.bg ?? SUB }) };
  };
  const q = (u: number, v: number): [number, number] => [rso.x + (0.5 - u / 0.86) * rso.w, rso.y + ((0.24 - v) / 0.53) * rso.h], P2 = rso.w / 0.86;
  const back = (u: number, v: number, k: number, name: string, hz: number, f: (d: ScreenData) => number, o: { n?: number; lo?: number; hi?: number; nums?: string[] } = {}): Screen<ScreenData> => {
    const [x, y] = q(u, v), r = k * P2;
    return { round: true, r: dialAt(x, y, r), hz, draw: (P, d) => dial(P, x, y, r, name, clamp(f(d), 0, 1), { n: 6, ...o, bg: SUB }) };
  };
  const face = (x: number, y: number, r: number, name: string, bg: string): Screen<ScreenData> => ({ round: true, r: dialAt(x, y, r), hz: 1, same: (d) => String(Math.floor(d.now.getTime() / 1000)), draw: (P, d) => {
    const s = d.now.getSeconds(), m = d.now.getMinutes() + s / 60, h = (d.now.getHours() % 12) + m / 60;
    dial(P, x, y, r, name, 0, { bg, n: 12, lo: -90, hi: 270, hands: [{ at: h / 12, len: 0.46, w: Math.max(2.2, r * 0.1) }, { at: m / 60, len: 0.74, w: Math.max(1.6, r * 0.07) }, { at: s / 60, len: 0.8, w: 0.9 }] });
  } });
  const small = (x: number, y: number, r: number, bg: string, hz: number): Screen<ScreenData> => ({ round: true, r: dialAt(x, y, r), hz, draw: (P, d) => {
    const box = dialAt(x, y, r);
    P.rect(box.x, box.y, box.w, box.h, bg);
    P.disc(x, y, r * 1.12, "#141618");
    P.disc(x, y, r, "#18191b");
    P.clip({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }, () => horizon(P, box, x, y, 1000, 1000, (r * 0.85) / 25000, d.pitch, d.bank, r * 0.00025, { sky: ["#6f98ba", "#9cbcd2"], ground: ["#463020", "#2e2016"] }), r * 0.85);
    P.line([[x - r * 0.5, y], [x - r * 0.15, y]], Y, 2.4);
    P.line([[x + r * 0.15, y], [x + r * 0.5, y]], Y, 2.4);
  } });
  /** Steady one-second-a-step way to show thousands, hundreds and tens on one hand. */
  const hundred = (v: number) => (((v % 1000) + 1000) % 1000) / 1000;
  const burn = (d: ScreenData, k: number) => engine(d, k, 34000).ff * (d.burner ? 1 : 0.3), slide = (d: ScreenData) => clamp((d.mach - 1.6) / 1.6, 0, 1), cit = (d: ScreenData) => tat(d);
  const [cx, cy] = at(416, 372), [tx, ty] = at(393, 563), [hx, hy] = at(482, 560), hr = 0.056 * PXM, tw = 0.082 * PXM, th = 0.1 * PXM, triple = at0(Math.round(tx - tw / 2), Math.round(ty - th / 2), Math.round(tw), Math.round(th));
  const [sx, sy] = at(470, 362), [ax, ay] = at(578, 465), ar = 33 * K;
  const [vx, vy] = q(0, 0.12), vr = 0.075 * P2, [mx, my] = q(0, -0.09), film = at0(Math.round(mx - (0.19 * P2) / 2), Math.round(my - (0.15 * P2) / 2), Math.round(0.19 * P2), Math.round(0.15 * P2));
  const [kx, ky] = q(-0.2, 0), [gx, gy] = q(0.2, 0), [fx, fy] = q(-0.28, 0.08), [zx, zy] = q(-0.3, -0.02);
  return [
    ballScreen(ball, 0.09, 0.14, GREY),
    { r: triple, hz: 6, draw: (P, d) => {
      P.rect(triple.x, triple.y, triple.w, triple.h, "#08090a");
      [["KEAS", String(Math.round(d.kt))], ["ALT", comma(Math.round(d.alt / 100) * 100).replace(",", " ")], ["MACH", d.mach.toFixed(2)]].forEach(([t, v], k) => {
        const y = ty - th * 0.36 + k * th * 0.31;
        P.rect(tx - tw * 0.44, y - th * 0.1, tw * 0.88, th * 0.2, "#16181a");
        P.text(tx, y, v, th * 0.125, AMB);
        P.text(tx, y + th * 0.145, t, th * 0.055, W);
      });
    } },
    // The compass: its card turns as the playne turns, the yellow needle points to the airport picked.
    { round: true, r: dialAt(hx, hy, hr), hz: 10, draw: (P, d) => {
      const box = dialAt(hx, hy, hr);
      P.rect(box.x, box.y, box.w, box.h, SUB);
      P.disc(hx, hy, hr, "#090a0b");
      card(P, hx, hy, hr * 0.95, d.hdg, { h: hr * 0.15, at: hr * 0.64, tick: [hr * 0.17, hr * 0.11] });
      if (d.to) needle(P, hx, hy, d.brg - d.hdg, -hr * 0.5, hr * 0.5, 2.6, Y);
      P.poly([[hx, hy - hr * 0.8], [hx - 4, hy - hr * 0.97], [hx + 4, hy - hr * 0.97]], "#ffb02a");
      P.line([[hx - hr * 0.3, hy + hr * 0.06], [hx + hr * 0.3, hy + hr * 0.06]], W, 2);
      P.line([[hx, hy - hr * 0.12], [hx, hy + hr * 0.26]], W, 2);
    } },
    small(sx, sy, 25 * K, SUB, 10),
    face(cx, cy, 17 * K, "CLOCK", PN),
    one(372, 470, 62, "MACH", 6, (d) => d.mach / 4, { n: 8, nums: ["0", "1", "2", "3", "4"] }),
    one(567, 405, 46, "G", 6, (d) => (d.load + 2) / 6, { n: 8, nums: ["-2", "0", "2", "4"] }),
    { round: true, r: dialAt(ax, ay, ar), hz: 8, draw: (P, d) => {
      dial(P, ax, ay, ar, "ALT", hundred(d.alt), { bg: SUB, n: 10, lo: -90, hi: 270, nums: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ""], under: 0.27 });
      P.rect(ax - ar * 0.42, ay - ar * 0.38, ar * 0.84, ar * 0.25, "#040506");
      P.text(ax, ay - ar * 0.255, comma(Math.round(d.alt / 20) * 20).replace(",", " "), ar * 0.17, W);
      const a = (-90 + 360 * hundred(d.alt)) * RAD;
      P.line([[ax, ay], [ax + Math.cos(a) * ar * 0.74, ay + Math.sin(a) * ar * 0.74]], W, ar * 0.06);
    } },
    // Climb: level points left, up is over the top, 6,000 ft a minute at the right.
    one(580, 550, 74, "VSI", 8, (d) => (180 + clamp(d.vs / 6000, -1, 1) * 170) / 360, { n: 12, lo: 0, hi: 360 }),
    ...([["RPM L", 640, 470, 0], ["RPM R", 688, 470, 1]] as const).map(([t, x, y, k]) => one(x, y, 42, t, 3, (d) => engine(d, k).n2 / 110)),
    ...([["EGT L", 640, 550, 0], ["EGT R", 688, 550, 1]] as const).map(([t, x, y, k]) => one(x, y, 42, t, 3, (d) => engine(d, k).itt / 1000)),
    ...([["NOZ L", 640, 592], ["NOZ R", 688, 592]] as const).map(([t, x, y]) => one(x, y, 42, t, 3, (d) => (d.burner ? 0.55 + 0.4 * clamp((d.power - 0.75) * 4, 0, 1) : 0.75 - 0.6 * d.power))),
    ...([["FF L", 640, 637, 0], ["FF R", 688, 637, 1]] as const).map(([t, x, y, k]) => one(x, y, 42, t, 3, (d) => burn(d, k) / 36000)),
    one(592, 640, 42, "SPIKE", 3, slide),
    one(592, 682, 42, "DOOR", 3, (d) => (d.mach < 1.4 ? 0.95 : 0.6 - 0.5 * slide(d))),
    one(250, 557, 44, "CIT", 3, (d) => (cit(d) + 60) / 520),
    one(322, 577, 44, "CIP", 3, (d) => clamp(0.1 + (d.kt / 500) ** 2 * (0.4 + d.mach * 0.13), 0, 1)),
    one(378, 700, 34, "CAB", 1, (d) => Math.min(d.alt, 26000) / 40000),
    one(400, 618, 44, "TEMP", 2, (d) => (cit(d) + 60) / 520),
    // --- the back seat
    back(0.18, 0.11, 0.032, "MACH", 4, (d) => d.mach / 4, { n: 8, nums: ["0", "1", "2", "3", "4"] }),
    back(-0.18, 0.11, 0.032, "ALT", 4, (d) => d.alt / 100000, { n: 10, nums: ["0", "20", "40", "60", "80", "100"] }),
    face(fx, fy, 0.028 * P2, "CLOCK", SUB),
    small(gx, gy, 0.03 * P2, SUB, 6),
    { round: true, r: dialAt(kx, ky, 0.03 * P2), hz: 6, draw: (P, d) => {
      const r = 0.03 * P2, box = dialAt(kx, ky, r);
      P.rect(box.x, box.y, box.w, box.h, SUB);
      P.disc(kx, ky, r, "#090a0b");
      card(P, kx, ky, r * 0.93, d.hdg, { h: r * 0.2, at: r * 0.58, tick: [r * 0.22, r * 0.12] });
      P.poly([[kx, ky - r * 0.75], [kx - 3, ky - r], [kx + 3, ky - r]], "#ffb02a");
    } },
    back(0.3, -0.02, 0.03, "KEAS", 4, (d) => d.kt / 600, { nums: ["0", "2", "4", "6"] }),
    face(zx, zy, 0.03 * P2, "TIME", SUB),
    // The downward view sight (the ground below, a few miles across) and the map that rolls by under it.
    { round: true, r: dialAt(vx, vy, vr), hz: 2, draw: (P, d) => {
      const box = dialAt(vx, vy, vr);
      P.rect(box.x, box.y, box.w, box.h, SUB);
      P.clip(box, () => moving(P, box, { ...d, to: null, ports: [], friends: [] }, { x: vx, y: vy, perNm: vr / clamp(d.agl / 4000, 2, 20), up: d.hdg, dim: 0.22 }), vr);
      P.ring(vx, vy, vr * 0.3, "#d6ded6", 1.4);
      P.line([[vx, vy - vr], [vx, vy + vr]], "#d6ded6");
    } },
    { r: film, hz: 1, draw: (P, d) => {
      const n = range("sr71", d, 20);
      moving(P, film, d, { x: mx, y: my, perNm: (film.h * 0.42) / n, up: d.hdg, dim: 0.16 });
      P.ring(mx, my, 8, "#1e2022", 1.6);
      P.rect(film.x, film.y, 48, 11, "rgba(0,0,0,.6)");
      P.text(film.x + 24, film.y + 5.5, `${n} NM`, 7, W);
      P.rect(film.x + film.w - 60, film.y, 60, 11, "rgba(0,0,0,.6)");
      P.text(film.x + film.w - 30, film.y + 5.5, minutes(d) === null ? `TRK ${deg3(d.trk)}` : `ETE ${ete(d)}`, 7, W);
    } },
  ];
}
