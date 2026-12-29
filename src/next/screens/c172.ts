// Live cockpit screens (Test3): the Cessna's two displays and its standby one (scripts/next/paint_c172.py; its own 1024x512 picture).
import { eteShort, engine, eta, clock, nm, signed, windText, type ScreenData } from "./data.ts";
import { Box, C, G, GR, M, Pen, R, W, Y, card, clamp, deg3, horizon, needle, sub, type Horizon, type Rect, type Screen } from "./kit.ts";
import { moving, range } from "./map.ts";
import { DIM, jet, readout, tape } from "./parts.ts";

const PFD = { x: 0, y: 0, w: 440, h: 324 }, MFD = { x: 444, y: 0, w: 440, h: 324 }, STBY = { x: 0, y: 330, w: 180, h: 180 }, BALL = { x: 190, y: 330, w: 180, h: 180 };
/** The screens' real size and the moving horizon's radius (scripts/next/c172.mjs), metres; metres a degree of pitch. */
const SW = 0.213, SH = 0.157, HR = 0.078, DEG_M = 0.0021;
const LOOK: Horizon = { sky: ["#165f9f", "#4690d6"], ground: ["#8a5a2c", "#4a3016"] };

function frame(b: Box, d: ScreenData, title: string, keys: [number, string][]): void {
  b.rect(0, 0, 1, 0.105, "#0c0e12");
  b.rect(0, 0.945, 1, 1, "#0c0e12");
  b.line([[0, 0.105], [1, 0.105]], "#5a6068");
  for (const [x, nav, a, c] of [[0.012, "NAV", "110.30", "112.15"], [0.735, "COM", "118.70", "121.90"]] as const)
    for (const [y, u, v, n] of [[0.028, c, "", 1], [0.076, a, "", 2]] as const) {
      b.text(x, y, `${nav}${n}`, 6, GR, "lm");
      b.text(x + 0.075, y, n === 1 ? a : c, 7.5, G, "lm");
      b.text(x + 0.17, y, n === 1 ? u : a, 7.5, W, "lm");
      void v;
    }
  b.text(0.5, 0.03, title, 7.5, W);
  b.text(0.5, 0.077, `GS ${Math.round(d.gs)} kt   DTK ${d.to ? deg3(d.brg) : "---"}°   TRK ${deg3(d.trk)}°   ETE ${eteShort(d)}`, 6.2, M);
  for (let k = 1; k < 12; k++) b.line([[k / 12, 0.952], [k / 12, 0.995]], "#50565e", 0.8);
  for (const [k, t] of keys) b.text((k + 0.5) / 12, 0.974, t, 5.8, W);
}

function pfd(P: Pen, d: ScreenData): void {
  const b = new Box(P, PFD), hz = 0.5 - 0.02 / SH, mid = hz * PFD.h;
  horizon(P, PFD, PFD.w / 2, mid, PFD.w / SW, PFD.h / SH, DEG_M, d.pitch, d.bank, 0, LOOK);
  frame(b, d, `GPS   ${d.from?.code ?? "----"}  >  ${d.to?.code ?? "----"}`, [[1, "INSET"], [3, "PFD"], [5, "CDI"], [7, "XPDR"], [8, "IDENT"], [9, "TMR"], [10, "NRST"], [11, "ALERTS"]]);
  b.rect(0.32, 0.118, 0.68, 0.158, "#0c0e12");
  const on = d.ap ? G : DIM;
  b.text(0.42, 0.138, "HDG", 6.5, on);
  b.text(0.5, 0.138, "AP", 6.5, on);
  b.text(0.6, 0.138, `ALT  ${Math.round(d.selAlt)}`, 6.5, d.ap ? G : W);
  b.rect(0.115, 0.16, 0.215, 0.6, "rgba(26,36,48,.88)");
  b.rect(0.785, 0.16, 0.9, 0.6, "rgba(26,36,48,.88)");
  b.rect(0.905, 0.2, 0.945, 0.56, "rgba(26,36,48,.88)");
  const gap = 0.046 * PFD.h, side = (x0: number, x1: number): Rect => sub(PFD, x0, 0.16, x1, 0.6), y = (kt: number) => mid - (kt - d.kt) * (gap / 5);
  // The Cessna's own speed colours: white with flaps, green, yellow, red.
  P.clip(sub(PFD, 0.2, 0.16, 0.215, 0.6), () => {
    const band = (a: number, z: number, x: number, c: string) => P.rect(x * PFD.w, y(z), 0.215 * PFD.w - x * PFD.w, y(a) - y(z), c);
    band(48, 129, 0.207, G);
    band(40, 85, 0.211, W);
    band(129, 163, 0.207, Y);
    band(163, 400, 0.207, R);
    if (!d.ground) band(-200, 40, 0.207, R);
  });
  tape(P, side(0.115, 0.215), mid, d.kt, gap / 5, 5, 10, { x0: 0.19 * 440, x1: 0.207 * 440, tx: 0.185 * 440, an: "rm", h: 8, least: 0 });
  tape(P, side(0.785, 0.9), mid, d.alt, gap / 50, 50, 100, { x0: 0.785 * 440, x1: 0.8 * 440, tx: 0.805 * 440, an: "lm", h: 8 });
  readout(P, 0.105 * 440, 0.2 * 440, mid, 0.032 * 324, String(Math.round(d.kt)), 11, W);
  readout(P, 0.79 * 440, 0.905 * 440, mid, 0.032 * 324, String(Math.round(d.alt / 10) * 10), 11, W);
  const v = clamp(d.vs / 2000, -1, 1) * 0.17;
  b.poly([[0.905, hz - v], [0.92, hz - v - 0.02], [0.945, hz - v - 0.02], [0.945, hz - v + 0.02], [0.92, hz - v + 0.02]], "#050608");
  if (Math.abs(d.vs) >= 100) b.text(0.932, hz - v, signed(d.vs / 100), 5.5, W);
  for (const k of [-2, -1, 1, 2]) b.line([[0.905, hz - k * 0.085], [0.915, hz - k * 0.085]], W, 1.1);
  b.rect(0.785, 0.118, 0.9, 0.158, "#0c0e12");
  b.text(0.842, 0.138, String(Math.round(d.selAlt)), 7.5, C);
  b.rect(0.785, 0.602, 0.9, 0.642, "#0c0e12");
  b.text(0.842, 0.622, "29.92IN", 6.5, C);
  b.rect(0.115, 0.602, 0.215, 0.642, "#0c0e12");
  b.text(0.165, 0.622, `TAS ${Math.round(d.tas)}`, 6.5, W);
  const [x, q] = b.p(0.5, 0.775);
  P.disc(x, q, 54, "#1c222a");
  card(P, x, q, 54, d.hdg, { h: 7.5, at: 40, tick: [7, 4] });
  if (d.to) needle(P, x, q, d.brg - d.hdg, -32, 40, 2.4);
  jet(P, x, q, 0.68);
  b.rect(0.455, 0.575, 0.545, 0.62, "#050608");
  b.frame(0.455, 0.575, 0.545, 0.62, W, 1);
  b.text(0.5, 0.598, `${deg3(d.hdg)}°`, 7.5, W);
  for (const [z, t, c] of [[0.66, `WIND ${windText(d)}`, W], [0.7, `OAT ${signed(d.oat, "°C")}`, W], [0.86, `LCL ${clock(d.now)}`, W], [0.9, "XPDR 1200 ALT", G]] as const) b.text(0.98, z, t, 6.5, c, "rm");
}

function inset(P: Pen, d: ScreenData, r: Rect): void {
  const [x, y] = [r.x + r.w / 2, r.y + r.h * 0.55], n = range("c172i", d, 5);
  moving(P, r, d, { x, y, perNm: 26 / n, up: d.hdg, labels: false });
  P.ring(x, y, 26, "#c8ced6", 1);
  P.poly([[x, y - 5], [x + 4, y + 5], [x - 4, y + 5]], W);
  P.frame(r.x, r.y, r.w, r.h, "#787e86", 1);
}

function mfd(P: Pen, d: ScreenData): void {
  const r = sub(MFD, 0.19, 0.105, 1, 0.945), q = new Box(P, r), b = new Box(P, MFD), n = range("c172", d, 5), [x, y] = q.p(0.5, 0.66), e = engine(d, 0), rpm = Math.round((700 + 2000 * clamp(d.power, 0, 1) ** 0.6 + d.kt * 1.1) / 10) * 10, gph = (1.6 + 13 * d.power * clamp(1 - d.alt / 60000, 0.5, 1)).toFixed(1);
  moving(P, r, d, { x, y, perNm: (0.38 * r.h) / n, up: 0, text: 7 });
  P.clip(r, () => {
    P.ring(x, y, 0.38 * r.h, "#e1e6ec", 1);
    P.c.save();
    P.c.translate(x, y);
    P.c.rotate((d.hdg * Math.PI) / 180);
    jet(P, 0, 0, 0.9);
    P.c.restore();
  });
  q.text(0.96, 0.06, "NORTH UP", 6.5, W, "rm");
  q.text(0.96, 0.95, `${n} NM`, 6.5, W, "rm");
  if (d.to) {
    q.rect(0.02, 0.9, 0.5, 0.985, "rgba(6,10,14,.8)", 2);
    q.text(0.04, 0.943, `${d.to.code}  ${nm(d.dist)} NM  ETA ${eta(d)}`, 6.5, M, "lm");
  }
  frame(b, d, "MAP - NAVIGATION MAP", [[0, "ENGINE"], [2, "MAP"], [9, "DCLTR"], [10, "CHART"], [11, "CHKLIST"]]);
  b.rect(0, 0.107, 0.19, 0.943, "#0c0f13");
  const [X, Q] = b.p(0.095, 0.225), a = (160 + 220 * clamp(rpm / 3000, 0, 1)) * (Math.PI / 180);
  P.arc(X, Q, 25, 160, 380, "#464e58", 3);
  P.arc(X, Q, 25, 314, 358, G, 3);
  P.arc(X, Q, 25, 358, 380, R, 3);
  P.line([[X, Q], [X + Math.cos(a) * 21, Q + Math.sin(a) * 21]], W, 2);
  b.text(0.095, 0.262, String(rpm), 8.5, W);
  b.text(0.095, 0.295, "RPM", 6, GR);
  ([["FFLOW GPH", Number(gph) / 18, gph], ["OIL PRES", 0.6, ""], ["OIL TEMP", 0.55, ""], ["EGT", clamp((e.itt - 300) / 600, 0, 1), ""], ["VAC", 0.5, ""]] as [string, number, string][]).forEach(([t, f, v], k) => {
    const z = 0.35 + k * 0.075, w = 0.025 + 0.14 * f;
    b.text(0.095, z, v ? `${t}  ${v}` : t, 5.8, W);
    b.line([[0.025, z + 0.03], [0.165, z + 0.03]], "#464e58", 2);
    b.line([[0.045, z + 0.03], [0.14, z + 0.03]], G, 2);
    b.poly([[w, z + 0.028], [w - 0.008, z + 0.012], [w + 0.008, z + 0.012]], W);
  });
  b.text(0.095, 0.735, "FUEL QTY GAL", 5.8, W);
  b.line([[0.025, 0.765], [0.165, 0.765]], "#464e58", 2);
  b.line([[0.05, 0.765], [0.165, 0.765]], G, 2);
  for (const z of [0.12, 0.135]) b.poly([[z, 0.76], [z - 0.008, 0.742], [z + 0.008, 0.742]], W);
  for (const [z, t, v] of [[0.81, "ENG", "1274.3 HRS"], [0.85, "VOLTS", "28.0  28.0"], [0.89, "AMPS", "+2.0"]] as const) {
    b.text(0.02, z, t, 5.8, GR, "lm");
    b.text(0.18, z, v, 5.8, G, "rm");
  }
}

function standby(P: Pen, d: ScreenData): void {
  const b = new Box(P, STBY), m = STBY.y + 0.46 * STBY.h;
  horizon(P, STBY, STBY.x + 90, m, STBY.w / 0.068, STBY.h / 0.068, DEG_M * (0.031 / HR), d.pitch, d.bank, 0, LOOK);
  b.rect(0, 0.1, 0.245, 0.9, "#181e26");
  b.rect(0.755, 0.1, 1, 0.9, "#181e26");
  const side = (x: number, w: number): Rect => ({ x: STBY.x + x * 180, y: STBY.y + 0.15 * 180, w: w * 180, h: 0.65 * 180 });
  tape(P, side(0, 0.245), m, d.kt, (0.13 * 180) / 10, 10, 10, { x0: 0.23 * 180, x1: 0.245 * 180, tx: 0.215 * 180, an: "rm", h: 8, least: 0 });
  tape(P, side(0.755, 0.245), m, d.alt, (0.13 * 180) / 100, 100, 100, { x0: 0.755 * 180, x1: 0.77 * 180, tx: 0.785 * 180, an: "lm", h: 7 });
  b.rect(0, 0, 1, 0.15, "#0e1115");
  b.rect(0, 0.8, 1, 1, "#0e1115");
  readout(P, 0.03 * 180, 0.24 * 180, m, 9, String(Math.round(d.kt)), 9, W);
  readout(P, 0.76 * 180, 0.985 * 180, m, 9, String(Math.round(d.alt / 10) * 10), 9, W);
  b.text(0.5, 0.1, "29.92 IN", 8, C);
  b.text(0.5, 0.87, `${deg3(d.hdg)}°`, 9, W);
}

export function c172(): Screen<ScreenData>[] {
  const small = { x: 4, y: 215, w: 89, h: 87 }, k = (BALL.w - 2) / (2 * HR);
  return [
    { r: PFD, hz: 15, draw: (P, d) => {
      pfd(P, d);
      inset(P, d, small);
    } },
    { r: BALL, hz: 15, draw: (P, d) => horizon(P, BALL, BALL.x + 90, BALL.y + 90, k, k, DEG_M, d.pitch, d.bank, 0.02, LOOK) },
    { r: MFD, hz: 2, draw: mfd },
    { r: STBY, hz: 10, draw: standby },
  ];
}
