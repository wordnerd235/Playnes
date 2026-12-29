// Live cockpit screens (Test3): the moving map, drawn with the game's own map pictures (as the minimap's).
import { px, TILE, tiles } from "../../ui/maps.ts";
import type { LatLon } from "../../sim/geo.ts";
import { C, M, W, type Pen, type Rect } from "./kit.ts";
import { type ScreenData } from "./data.ts";

export interface MapLook {
  /** Where on the picture the playne is (points), and points a nautical mile. */
  x: number;
  y: number;
  perNm: number;
  /** Which way is up (degrees). */
  up: number;
  /** Middle of the map, if not the playne. */
  at?: LatLon;
  text?: number;
  dim?: number;
  friends?: boolean;
  labels?: boolean;
}
const RAD = Math.PI / 180;

/** A round distance for the outer ring: about six minutes' flying, never jumping to and fro. */
const NICE = [2, 5, 10, 20, 40, 80, 160, 320];
const kept = new Map<string, number>();
export function range(key: string, d: ScreenData, least = 5): number {
  const want = Math.max(least, d.gs / 10), old = kept.get(key);
  if (old && want < old * 0.95 && want > (NICE[NICE.indexOf(old) - 1] ?? 0) * 0.8 && old >= least) return old;
  const r = NICE.find((v) => v >= want) ?? 320;
  kept.set(key, r);
  return r;
}

export function moving(P: Pen, r: Rect, d: ScreenData, o: MapLook): (p: LatLon) => [number, number] {
  const c = P.c, mid = o.at ?? d.pos, mPerPt = 1852 / o.perNm, cos = Math.cos(mid.lat * RAD), text = o.text ?? 7.5;
  const z = Math.max(4, Math.min(10, Math.ceil(Math.log2((156543.034 * cos) / mPerPt) - 0.4)));
  const k = (156543.034 * cos) / 2 ** z / mPerPt, m = px(mid.lat, mid.lon, z), a = -o.up * RAD, ca = Math.cos(a), sa = Math.sin(a);
  const at = (p: LatLon): [number, number] => {
    const q = px(p.lat, p.lon, z), x = (q.x - m.x) * k, y = (q.y - m.y) * k;
    return [o.x + x * ca - y * sa, o.y + x * sa + y * ca];
  };
  P.clip(r, () => {
    P.rect(r.x, r.y, r.w, r.h, "#20344a");
    c.save();
    c.translate(o.x, o.y);
    c.rotate(a);
    const far = Math.max(...[r.x, r.x + r.w].flatMap((x) => [r.y, r.y + r.h].map((y) => Math.hypot(x - o.x, y - o.y)))) / k;
    const x0 = Math.floor((m.x - far) / TILE), x1 = Math.floor((m.x + far) / TILE), y0 = Math.floor((m.y - far) / TILE), y1 = Math.floor((m.y + far) / TILE);
    // (Only those that reach into the picture.)
    const cx = r.x + r.w / 2 - o.x, cy = r.y + r.h / 2 - o.y, mx = (cx * ca + cy * sa) / k + m.x, my = (-cx * sa + cy * ca) / k + m.y, reach = Math.hypot(r.w, r.h) / 2 / k + TILE * 0.71;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      if (Math.hypot((x + 0.5) * TILE - mx, (y + 0.5) * TILE - my) > reach) continue;
      tiles.draw(c, z, x, y, (x * TILE - m.x) * k, (y * TILE - m.y) * k, TILE * k + 0.6, () => {});
    }
    c.restore();
    P.rect(r.x, r.y, r.w, r.h, `rgba(6,14,24,${o.dim ?? 0.36})`);
    if (d.to) {
      const pts = d.route && d.route.length > 1 ? d.route.map(at) : [at(d.to)];
      P.line([at(d.pos), ...pts], M, 3);
    }
    for (const a_ of d.ports) {
      const [x, y] = at(a_), aim = a_.code === d.to?.code;
      if (x < r.x - 20 || x > r.x + r.w + 20 || y < r.y - 20 || y > r.y + r.h + 20) continue;
      P.ring(x, y, 4.5, aim ? M : C, 1.7);
      if (o.labels !== false) {
        P.text(x, y + 12.8, a_.code, text, "rgba(0,0,0,.75)");
        P.text(x, y + 12, a_.code, text, W);
      }
    }
    if (o.friends !== false) for (const f of d.friends) {
      const [x, y] = at(f), t = (f.heading - o.up) * RAD, s = Math.sin(t), q = Math.cos(t);
      P.poly([[0, -7], [5, 6], [0, 3], [-5, 6]].map(([u, v]) => [x + u * q - v * s, y + u * s + v * q] as const), "#c98bff");
    }
  });
  return at;
}
