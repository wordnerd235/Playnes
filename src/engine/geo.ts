// WGS84 maths for the three.js engine (Test2), in float64 on three's Matrix4/Vector3.
// Mirrors what the Cesium code does with Cartesian3.fromDegrees and
// Transforms.eastNorthUpToFixedFrame, so the same lat/lon/height lands on the same spot.

import { Matrix4, Vector3 } from "three";

const A = 6378137.0; // WGS84 semi-major axis (m)
const F = 1 / 298.257223563;
const E2 = F * (2 - F); // first eccentricity squared
const B = A * (1 - F);
const EP2 = (A * A - B * B) / (B * B);
const DEG = Math.PI / 180;

/** Earth-centred, earth-fixed position (metres) of a point at lat/lon (degrees) and height. */
export function ecefFromLLH(lat: number, lon: number, h: number, out = new Vector3()): Vector3 {
  const la = lat * DEG;
  const lo = lon * DEG;
  const sl = Math.sin(la);
  const cl = Math.cos(la);
  const n = A / Math.sqrt(1 - E2 * sl * sl);
  return out.set((n + h) * cl * Math.cos(lo), (n + h) * cl * Math.sin(lo), (n * (1 - E2) + h) * sl);
}

/** lat/lon (degrees) and height (metres) of an ECEF point (Bowring's method, sub-mm near the ground). */
export function llhFromEcef(p: Vector3, out = { lat: 0, lon: 0, height: 0 }): { lat: number; lon: number; height: number } {
  const x = p.x;
  const y = p.y;
  const z = p.z;
  const r = Math.hypot(x, y);
  const th = Math.atan2(z * A, r * B);
  const st = Math.sin(th);
  const ct = Math.cos(th);
  let la = Math.atan2(z + EP2 * B * st * st * st, r - E2 * A * ct * ct * ct);
  // One Newton refinement for the height.
  const sl = Math.sin(la);
  const n = A / Math.sqrt(1 - E2 * sl * sl);
  let h = Math.abs(la) < 1.4 ? r / Math.cos(la) - n : z / sl - n * (1 - E2);
  la = Math.atan2(z, r * (1 - (E2 * n) / (n + h)));
  const sl2 = Math.sin(la);
  const n2 = A / Math.sqrt(1 - E2 * sl2 * sl2);
  h = Math.abs(la) < 1.4 ? r / Math.cos(la) - n2 : z / sl2 - n2 * (1 - E2);
  out.lat = la / DEG;
  out.lon = Math.atan2(y, x) / DEG;
  out.height = h;
  return out;
}

/** East, north and up unit vectors at lat/lon. */
export function enuAxes(lat: number, lon: number, e = new Vector3(), n = new Vector3(), u = new Vector3()) {
  const la = lat * DEG;
  const lo = lon * DEG;
  const sla = Math.sin(la);
  const cla = Math.cos(la);
  const slo = Math.sin(lo);
  const clo = Math.cos(lo);
  e.set(-slo, clo, 0);
  n.set(-sla * clo, -sla * slo, cla);
  u.set(cla * clo, cla * slo, sla);
  return { e, n, u };
}

/** Local east-north-up frame at a point (columns: east, north, up, position). */
export function enuFrame(lat: number, lon: number, h: number, out = new Matrix4()): Matrix4 {
  const { e, n, u } = enuAxes(lat, lon, _e, _n, _u);
  const p = ecefFromLLH(lat, lon, h, _p);
  // prettier-ignore
  return out.set(
    e.x, n.x, u.x, p.x,
    e.y, n.y, u.y, p.y,
    e.z, n.z, u.z, p.z,
    0, 0, 0, 1,
  );
}

export interface BodyVectors {
  pos: Vector3;
  fwd: Vector3;
  right: Vector3;
  up: Vector3;
}

/** Position and orientation vectors of a body at lat/lon/alt with heading/pitch/bank (degrees). */
export function frameVectors(lat: number, lon: number, alt: number, heading: number, pitch: number, bank: number, out?: BodyVectors): BodyVectors {
  const o = out ?? { pos: new Vector3(), fwd: new Vector3(), right: new Vector3(), up: new Vector3() };
  const { e, n, u } = enuAxes(lat, lon, _e, _n, _u);
  ecefFromLLH(lat, lon, alt, o.pos);
  const h = heading * DEG;
  const th = pitch * DEG;
  const ph = bank * DEG;
  const sh = Math.sin(h);
  const ch = Math.cos(h);
  const st = Math.sin(th);
  const ct = Math.cos(th);
  o.fwd.set(0, 0, 0).addScaledVector(e, sh * ct).addScaledVector(n, ch * ct).addScaledVector(u, st);
  const r0 = _r0.set(0, 0, 0).addScaledVector(e, ch).addScaledVector(n, -sh);
  const u0 = _u0.crossVectors(r0, o.fwd);
  const cp = Math.cos(ph);
  const sp = Math.sin(ph);
  o.right.copy(r0).multiplyScalar(cp).addScaledVector(u0, -sp);
  o.up.copy(u0).multiplyScalar(cp).addScaledVector(r0, sp);
  return o;
}

/**
 * Model matrix for a glTF built with nose +Z, up +Y, left +X, as three loads it (no axis
 * conversion): column X = left, Y = up, Z = forward. Puts every model point on the same ECEF
 * spot as the Cesium frameMatrix in planeView.ts.
 */
export function frameMatrix(lat: number, lon: number, alt: number, heading: number, pitch: number, bank: number, scale: number, out = new Matrix4()): Matrix4 {
  const f = frameVectors(lat, lon, alt, heading, pitch, bank, _fv);
  const s = scale;
  // prettier-ignore
  return out.set(
    -f.right.x * s, f.up.x * s, f.fwd.x * s, f.pos.x,
    -f.right.y * s, f.up.y * s, f.fwd.y * s, f.pos.y,
    -f.right.z * s, f.up.z * s, f.fwd.z * s, f.pos.z,
    0, 0, 0, 1,
  );
}

const _e = new Vector3();
const _n = new Vector3();
const _u = new Vector3();
const _p = new Vector3();
const _r0 = new Vector3();
const _u0 = new Vector3();
const _fv: BodyVectors = { pos: new Vector3(), fwd: new Vector3(), right: new Vector3(), up: new Vector3() };
