// Which way something points, as three directions [east, north, up] in place of heading, pitch and bank: those jump when the
// nose goes past straight up (the stunt biplane; a friend's one too).
import { DEG, clamp, wrap360 } from "./geo.ts";

export type V3 = [number, number, number];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix = (a: V3, x: number, b: V3, y: number): V3 => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Turn v round the unit vector k by `a` radians. */
export function turn(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}

/** The way it points: nose, right wing and up, each as [east, north, up]. */
export interface Axes {
  f: V3;
  r: V3;
  u: V3;
}
export function axesOf(heading: number, pitch: number, bank: number): Axes {
  const h = heading * DEG, th = pitch * DEG, ph = bank * DEG;
  const f: V3 = [Math.sin(h) * Math.cos(th), Math.cos(h) * Math.cos(th), Math.sin(th)], r0: V3 = [Math.cos(h), -Math.sin(h), 0], u0 = cross(r0, f);
  return { f, r: mix(r0, Math.cos(ph), u0, -Math.sin(ph)), u: mix(u0, Math.cos(ph), r0, Math.sin(ph)) };
}
export function anglesOf(a: Axes): { heading: number; pitch: number; bank: number } {
  const h = Math.atan2(a.f[0], a.f[1]), r0: V3 = [Math.cos(h), -Math.sin(h), 0], u0 = cross(r0, a.f);
  return { heading: wrap360(h / DEG), pitch: Math.asin(clamp(a.f[2], -1, 1)) / DEG, bank: Math.atan2(-dot(a.r, u0), dot(a.r, r0)) / DEG };
}
/** Part of the way from one to the other. */
export function between(a: Axes, b: Axes, t: number): Axes {
  const f = unit(mix(a.f, 1 - t, b.f, t)), u0 = mix(a.u, 1 - t, b.u, t), u = unit(mix(u0, 1, f, -dot(u0, f)));
  return { f, r: cross(f, u), u };
}
