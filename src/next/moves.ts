// Test3's body movement (replaces src/avatar/moves.ts in that build): the feet are put down on real
// places (the floor, each tread of the steps, each rung of the ladder) and the legs, arms and hips
// follow, instead of swinging to and fro while the body slides along.
//
// Everything is worked out in the playne's frame (x left, y up, z to the nose, metres).

import type { CabinRig, CabinSeat } from "../data/rigTypes.ts";
import type { Figure, Moves, Script, SeatMove, WalkMoment } from "../avatar/moves.ts";
import { blendPose, headTop, reach, standPose, type Pose, type V3 } from "../avatar/pose.ts";
import { seatFit, seatPose } from "../avatar/cabin.ts";
import { clearFoot, clearHead, NOWHERE, type Aside } from "./room.ts";
import { ARM_OUT, EYE_IN_HEAD, FORE_LEN, JOINTS, LEAN_DROP, SHIN_LEN } from "./rig.ts";
export { backwards } from "../avatar/moves.ts";

const DEG = Math.PI / 180;
const THIGH = -JOINTS.shinL[1], UPPER = -JOINTS.foreL[1], HIP_Y = JOINTS.hips[1], LEG_Y = -JOINTS.legL[1];
/** Ankle above the sole (and a little: the sole sags as the ankle bends). */
export const ANKLE = HIP_Y - LEG_Y - THIGH - SHIN_LEN + 0.008;
/** From the spine's foot to the chest, which takes 0.4 of a forward bend (rig.ts, spread). */
const CHEST = 0.1362, CHEST_Z = 0.0097;
/** The front of the shoe, ahead of the ankle. */
const TOE = 0.215;
const LEG = THIGH + SHIN_LEN - 0.012;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const turnBy = (a: number, b: number) => ((b - a + 540) % 360 + 360) % 360 - 180;
const lean2drop = (a: number) => { const k = clamp(a / (10 * DEG), 0, 8), i = Math.min(7, Math.floor(k)); return LEAN_DROP[i] + (LEAN_DROP[i + 1] - LEAN_DROP[i]) * (k - i); };
/** How far to lean for the head to come down by d (scale 1). */
export function leanTo(d: number): number {
  let lo = 0, hi = 80 * DEG;
  if (d <= 0) return 0;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (lean2drop(m) < d) lo = m; else hi = m; }
  return hi;
}
/** Forward and left of someone facing `yaw` (right of the nose). */
const ahead = (yaw: number): V3 => [-Math.sin(yaw * DEG), 0, Math.cos(yaw * DEG)];
const leftOf = (yaw: number): V3 => [Math.cos(yaw * DEG), 0, Math.sin(yaw * DEG)];

interface Body {
  hip: V3;
  yaw: number;
  scale: number;
  /** Forward (+) or back, radians. */
  lean: number;
  /** Tilted to the right, radians. */
  roll?: number;
  headPitch?: number;
  /** Ankles, left and right; and how far each toe points down. */
  feet: [V3, V3];
  toes?: [number, number];
  /** Hands: where, and how firmly they hold on (0: the arm's own turns below). */
  hands?: [Hold | null, Hold | null];
  /** Arms' own turns: swing of the left and right (radians, + back), and how far they are tucked in. */
  swing?: [number, number];
  tuck?: number;
}
type Hold = { at: V3; w: number };

/** Where tucked-in hands go, from the chest (scale 1). */
const FOLDED: [V3, V3] = [[0.075, -0.2, 0.2], [-0.075, -0.2, 0.2]];

/** The body with its feet and hands where they are asked to be. */
export function figure(b: Body): Figure {
  const k = b.scale, root: V3 = [b.hip[0], b.hip[1] - HIP_Y * k, b.hip[2]], f = ahead(b.yaw), l = leftOf(b.yaw);
  const local = (p: V3): V3 => { const dx = p[0] - root[0], dz = p[2] - root[2]; return [(dx * l[0] + dz * l[2]) / k, (p[1] - root[1]) / k, (dx * f[0] + dz * f[2]) / k]; };
  const turns: Pose["turns"] = {}, curl = b.lean > 0 ? b.lean * 0.4 : 0, base = b.lean - curl;
  const roll = b.roll ?? 0, cr = Math.cos(roll), sr = Math.sin(roll);
  turns.torso = [b.lean, roll];
  turns.head = [-b.lean * (b.lean > 0 ? 0.7 : 0.85) + (b.headPitch ?? 0), -roll * 0.8];
  const foot: [number, number] = [b.toes?.[0] ?? 0, b.toes?.[1] ?? 0];
  // The chest (what the shoulders hang from), bent forward with the back.
  const T: V3 = [0, HIP_Y + JOINTS.torso[1], JOINTS.torso[2]];
  const chest: V3 = [0, T[1] + CHEST * Math.cos(base) - CHEST_Z * Math.sin(base), T[2] + CHEST * Math.sin(base) + CHEST_Z * Math.cos(base)];
  for (const [i, s] of [[0, "L"], [1, "R"]] as const) {
    const lj = JOINTS[`leg${s}`], hip: V3 = [lj[0], HIP_Y + lj[1], lj[2]];
    const flat = local(b.feet[i]);
    let [up, low] = reach(hip, flat, THIGH, SHIN_LEN, true);
    // An ankle only bends so far: with the knee well ahead of it the heel comes up, toes staying put.
    for (let n = 0, h = 0; n < 4; n++) {
      const want = clamp(up[0] + low[0] - 0.65, 0, 0.75);
      if (want <= h + 0.01) break;
      h = want;
      foot[i] = Math.max(b.toes?.[i] ?? 0, h);
      [up, low] = reach(hip, [flat[0], flat[1] + TOE * Math.sin(h), flat[2] + TOE * (1 - Math.cos(h))], THIGH, SHIN_LEN, true);
    }
    turns[`leg${s}`] = up;
    turns[`shin${s}`] = low;
    const aj = JOINTS[`arm${s}`], sg = i === 0 ? 1 : -1, tuck = b.tuck ?? 0, sw = b.swing?.[i] ?? 0;
    let arm: [number, number] = [sw, sg * ARM_OUT * DEG - roll], fore: [number, number] = [-0.2 - Math.max(0, -sw) * 0.5, 0];
    // Tucked in for a tight place: hands together in front of the belt, elbows at the sides.
    if (tuck > 0.01) {
      const [a1, a2] = reach([aj[0], aj[1] - CHEST, aj[2] - CHEST_Z], FOLDED[i], UPPER, FORE_LEN, false);
      arm = [mix(sw - b.lean * 0.75, a1[0], tuck), mix(sg * ARM_OUT * DEG, a1[1], tuck)];
      fore = [mix(-0.2 - Math.max(0, -sw) * 0.5, a2[0], tuck), a2[1] * tuck];
    } else arm[0] -= b.lean * 0.75; // (Arms hang down even when the body leans over.)
    const h = b.hands?.[i];
    if (h && h.w > 0) {
      const p0 = local(h.at), dy = p0[1] - T[1], p: V3 = [p0[0] * cr + dy * sr, T[1] - p0[0] * sr + dy * cr, p0[2]], c = Math.cos(b.lean), n = Math.sin(b.lean), y = p[1] - chest[1], z = p[2] - chest[2];
      const rel: V3 = [p[0], y * c + z * n, -y * n + z * c];
      const [a1, a2] = reach([aj[0], aj[1] - CHEST, aj[2] - CHEST_Z], rel, UPPER, FORE_LEN, false);
      arm = [mix(arm[0], a1[0], h.w), mix(arm[1], a1[1], h.w)];
      fore = [mix(fore[0], a2[0], h.w), mix(fore[1], a2[1], h.w)];
    }
    turns[`arm${s}`] = arm;
    turns[`fore${s}`] = fore;
  }
  const up = JOINTS.head[1] - CHEST, hz = JOINTS.head[2] - CHEST_Z;
  const c = Math.cos(b.lean), n = Math.sin(b.lean), neckY = chest[1] + up * c - hz * n, neckZ = chest[2] + up * n + hz * c;
  const ez = neckZ + EYE_IN_HEAD[2], ex = -(neckY - T[1]) * sr, ey = T[1] + (neckY - T[1]) * cr + EYE_IN_HEAD[1];
  return { root, yaw: b.yaw, scale: k, pose: { turns, drop: 0, feet: foot }, eye: [root[0] + (f[0] * ez + l[0] * ex) * k, root[1] + ey * k, root[2] + (f[2] * ez + l[2] * ex) * k] };
}

/** Where the head of a body is (its middle, top and chin), once moved aside. */
function headOf(b: Body, hat: string): (a: Aside) => [number, number, number, number] {
  const k = b.scale, f = ahead(b.yaw), l = leftOf(b.yaw), up = JOINTS.head[1] - CHEST, hz = JOINTS.head[2] - CHEST_Z;
  return (a) => {
    const lean = b.lean + a.lean, roll = (b.roll ?? 0) + a.roll, base = lean > 0 ? lean * 0.6 : lean, c = Math.cos(lean), n = Math.sin(lean), cr = Math.cos(roll);
    const y = CHEST * Math.cos(base) - CHEST_Z * Math.sin(base) + up * c - hz * n;
    const z = JOINTS.torso[2] + CHEST * Math.sin(base) + CHEST_Z * Math.cos(base) + up * n + hz * c + 0.035, x = -y * Math.sin(roll);
    const top = b.hip[1] - a.sink + (headTop(hat) - HIP_Y - (lean > 0 ? lean2drop(lean) : 0) - (JOINTS.head[1] + 0.2) * (1 - cr)) * k;
    return [b.hip[0] + (f[0] * z + l[0] * x) * k, b.hip[2] + (f[2] * z + l[2] * x) * k, top, b.hip[1] - a.sink + (JOINTS.torso[1] + y * cr - 0.09) * k];
  };
}
const aside = (b: Body, a: Aside, w = 1): Body => ({ ...b, lean: b.lean + a.lean * w, roll: (b.roll ?? 0) + a.roll * w, hip: [b.hip[0], b.hip[1] - a.sink * w, b.hip[2]] });

// ---------------------------------------------------------------- walking: places to put a foot

/** From where you may stand (the end of a floor area) to its edge. */
const RISER = 0.085;
interface Stair { x: number; y: number }
const stairs = new WeakMap<CabinRig, Stair[]>();
/** The places a foot goes on the way up: the ground, each tread, the sill and the cabin floor. */
function landings(c: CabinRig): Stair[] {
  let out = stairs.get(c);
  if (out) return out;
  const st = c.stairs!, mid = (st.z[0] + st.z[1]) / 2, last = st.steps[st.steps.length - 1];
  const x = (s: { x: number[] }) => (s.x[0] + s.x[1]) / 2;
  const run = st.steps.length > 1 ? (x(last) - x(st.steps[0])) / (st.steps.length - 1) : 0.25;
  out = [{ x: x(last) + 2 * run, y: 0 }, { x: x(last) + run, y: 0 }, ...[...st.steps].reverse().map((s) => ({ x: x(s), y: s.y })), { x: st.sill[0] - 0.1, y: st.sill[1] }];
  // Any step inside the doorway, then the floor.
  const inside = (c.floors ?? []).filter((f) => mid >= f[2] && mid <= f[3]).sort((a, b) => b[1] - a[1]);
  for (const f of inside) {
    const p = out[out.length - 1];
    if (Math.abs(f[4] - p.y) <= 0.04) p.y = Math.max(p.y, f[4]);
    if (f[4] > p.y + 0.04) {
      // (Only the front of the foot goes on a step too short for all of it.)
      p.x = Math.max(p.x, f[1] + RISER + 0.1);
      out.push({ x: Math.min(p.x - 0.2, f[1] - 0.05), y: f[4] });
    } else if (f[4] < p.y - 0.04) out.push({ x: Math.min(p.x - 0.22, f[1] - 0.02), y: f[4] }); // (over the sill and down)
  }
  const p = out[out.length - 1];
  for (let i = 1; i <= 3; i++) out.push({ x: p.x - 0.35 * i, y: p.y });
  stairs.set(c, out);
  return out;
}
/** How far up the steps x is, counted in landings. */
function along(q: Stair[], x: number): number {
  if (x >= q[0].x) return 0;
  for (let i = 0; i + 1 < q.length; i++) if (x >= q[i + 1].x) return i + (q[i].x - x) / (q[i].x - q[i + 1].x);
  return q.length - 1;
}

// A foot stays on its place from half a step before the body is over it until OFF after; then it
// swings to the place two further on. (s counts steps; one foot has the even places, one the odd.)
const ON = 0.45, OFF = 0.6;
function footPhase(s: number, odd: number, ON: number, OFF: number): { from: number; to: number; t: number } {
  const j = Math.floor((s + ON - odd) / 2) * 2 + odd, d = s - j;
  if (d <= OFF) return { from: j, to: j, t: 0 };
  return { from: j, to: j + 2, t: (d - OFF) / (2 - ON - OFF) };
}

const LIVELY = { leg: 430 * DEG, shin: 620 * DEG, arm: 480 * DEG, fore: 480 * DEG };
function walker(): (m: WalkMoment) => Figure {
  let s = 0, still = 1, yaw: number | null = null, steps = 0, hipY: number | null = null, away = NOWHERE, tuck = 0, rail = 0, lean = 0, stride = 0.45, railSide = -1, par = 0, was: Pose["turns"] | null = null;
  return (m) => {
    const k = m.scale, speed = Math.hypot(m.v.x, m.v.z), q = (r: number) => 1 - Math.exp(-m.dt * r);
    const stair = m.cabin.stairs && m.onSteps ? landings(m.cabin) : null;
    still += ((speed < 0.12 ? 1 : 0) - still) * q(speed < 0.12 ? 7 : 16);
    // The body follows the way through where it is tight (you can still look anywhere).
    const across = stair || m.narrow === 2, narrow1 = m.narrow === 1 || (!m.narrow && m.duck > 0.25);
    let want = m.heading;
    if (across || narrow1) {
      const axis = across ? 90 : 0, now = yaw ?? m.heading;
      const face = speed > 0.15 && Math.abs(turnBy(m.heading, Math.atan2(-m.v.x, m.v.z) / DEG)) < 100 ? Math.atan2(-m.v.x, m.v.z) / DEG : Math.abs(turnBy(now, m.heading)) > 110 ? m.heading : now;
      want = Math.abs(turnBy(face, axis)) <= 90 ? axis : axis + 180;
    }
    if (yaw === null) { yaw = want; steps = stair ? 1 : 0; }
    const dy = turnBy(yaw, want);
    yaw = (yaw + dy * q(9) + 360) % 360;
    steps += ((stair ? 1 : 0) - steps) * q(9);
    const f = ahead(yaw), l = leftOf(yaw), going = speed > 0.05 ? [m.v.x / speed, m.v.z / speed] : [f[0], f[2]];
    const fwd = going[0] * f[0] + going[1] * f[2], side = going[0] * l[0] + going[1] * l[2];
    const wantStride = (0.28 + 0.24 * clamp(speed / 1.1, 0, 1.4)) * k * mix(1, 0.55, Math.abs(side));
    stride += (wantStride - stride) * q(6);
    s += ((speed * m.dt) + Math.abs(dy) * q(9) * 0.0035 * k) / stride;
    // Feet on the floor.
    const wide = mix(0.09, 0.075, tuck) * k;
    const floorAt = (x: number, z: number) => { const y = m.floor(x, z); return y !== null && Math.abs(y - m.at[1]) < 0.4 ? Math.min(y, m.at[1] + 0.1) : m.at[1]; };
    const upward = clamp(-f[0], -1, 1) / 2 + 0.5; // 1: facing up the steps, 0: down
    const lay = (i: number, S: number, stairNow: Stair[] | null) => {
      // (On the steps a foot is put on its tread well before the body is over it, going up, and
      // stays on it well after, going down. Counted from the foot of the steps either way.)
      const on = mix(0.72, 0.85, upward), off = mix(0.38, 0.26, upward);
      const ph = stairNow ? footPhase(S, (i + par) % 2, on, off) : footPhase(S, i, ON, OFF), sg = i === 0 ? 1 : -1;
      const place = (n: number): V3 => {
        if (stairNow) {
          const e = stairNow[clamp(n, 0, stairNow.length - 1)], down = f[0] > 0 ? 0.085 : 0;
          const p: V3 = [e.x - f[0] * (f[0] < 0 ? 0.105 * k + 0.12 * Math.max(0, 1 - k) : 0.065 * k) + down * Math.abs(f[0]) + l[0] * wide * sg * 0.6, e.y, m.at[2] + l[2] * wide * sg];
          return p[0] < m.cabin.stairs!.sill[0] + 0.15 ? clearFoot(m.cabin.room, p, f, k, false) : p;
        }
        const d = (n - S) * stride * (1 - still);
        const lat = side * d, far = Math.abs(lat) > 0 ? clamp(sg * wide * (1 + 0.35 * Math.abs(side)) + lat * 0.62, sg > 0 ? wide * 0.55 : -9, sg > 0 ? 9 : -wide * 0.55) : sg * wide;
        const x = m.at[0] + f[0] * fwd * d + l[0] * far - f[0] * 0.05 * k, z = m.at[2] + f[2] * fwd * d + l[2] * far - f[2] * 0.05 * k;
        return clearFoot(m.cabin.room, [x, floorAt(x, z), z], f, k);
      };
      const a = place(ph.from), b = place(ph.to), t0 = clamp(ph.t, 0, 1), t = mix(t0, Math.round(t0), still), e = ease(t);
      if (stairNow) return climbStep(a, b, t, ph.t === 0, clamp((S - ph.from) / off, 0, 1) * upward);
      const lift = 0.055 * (1 - still) * Math.sin(Math.PI * t) * (0.6 + 0.4 * k);
      // Heel up as the foot leaves, toe up as it lands.
      const toe = Math.sin(Math.PI * clamp(t * 1.6, 0, 1)) * 0.45 * (1 - still) * (fwd >= 0 ? 1 : 0.3) - Math.sin(Math.PI * clamp(t * 1.6 - 0.6, 0, 1)) * 0.22 * (1 - still) * Math.max(0, fwd);
      // (Pointing the toes needs the ankle higher, or they would go into the floor.)
      const p: V3 = [mix(a[0], b[0], e), mix(a[1], b[1], e) + Math.max(lift, TOE * Math.sin(Math.max(0, toe)) * k) + ANKLE * k, mix(a[2], b[2], e)];
      // (On a slope, like the Chinook's ramp, the sole lies along it.)
      const tilt = floorAt(p[0] + f[0] * 0.14, p[2] + f[2] * 0.14) - floorAt(p[0], p[2]);
      return { p, toe: toe - (Math.abs(tilt) < 0.045 ? Math.atan2(tilt, 0.14) : 0), planted: ph.t === 0 || t < 0.02 || t > 0.98, t };
    };
    // One foot from its tread to the one after next: an arc that clears the edges on the way (up
    // first and then over them; or out first and then down), at the pace of a careful step.
    // (t counts up the steps, so going down it runs from 1 to 0.)
    const climbStep = (a: V3, b: V3, t: number, planted: boolean, push: number) => {
      const e = ease(t), rise = b[1] - a[1], c = 1 - e, w = [c * c * c, 3 * c * c * e, 3 * c * e * e, e * e * e];
      const p1: V3 = [mix(a[0], b[0], 0.05), a[1] + rise * mix(0.62, 1.05, upward) + 0.02, a[2]], p2: V3 = [mix(a[0], b[0], mix(0.5, 0.95, upward)), b[1] + mix(0.05, 0.1, upward), b[2]];
      const p = [0, 1, 2].map((n) => w[0] * a[n] + w[1] * p1[n] + w[2] * p2[n] + w[3] * b[n]) as V3;
      // Going up, the heel comes up as the other foot takes the weight, and the toes point a little as it goes.
      const toe = planted ? 0.42 * ease(push) : mix(-0.12, 0.42, upward) * (1 - ease(t * 2.2)) * upward - 0.14 * Math.sin(Math.PI * t) * upward + 0.22 * Math.sin(Math.PI * clamp(1 - t * 1.4, 0, 1)) * (1 - upward);
      p[1] += (ANKLE + TOE * Math.sin(Math.max(0, toe)) * (planted ? 1 : c)) * k;
      return { p, toe, planted: planted || t < 0.02 || t > 0.98, t };
    };
    // Onto the steps and off them with whichever foot is next, not a change of feet on the spot.
    if (m.cabin.stairs && (stair || steps > 0.01)) {
      const n = along(landings(m.cabin), m.at[0]), d = f[0] < 0 ? n : -n;
      if (steps < 0.2) par = Math.abs(Math.round(s - d)) % 2;
      else if (steps > 0.97) s = d + par + 1000;
    }
    let L = lay(0, s, null), R = lay(1, s, null);
    if (steps > 0.01 && m.cabin.stairs) {
      const q2 = landings(m.cabin), n = along(q2, m.at[0]);
      const a = lay(0, n, q2), b = lay(1, n, q2), w = ease(steps);
      L = { p: mix3(L.p, a.p, w), toe: mix(L.toe, a.toe, w), planted: a.planted, t: a.t };
      R = { p: mix3(R.p, b.p, w), toe: mix(R.toe, b.toe, w), planted: b.planted, t: b.t };
    }
    // On the steps the body rises evenly from tread to tread.
    if (steps > 0.01 && m.cabin.stairs) {
      const q2 = landings(m.cabin), n = along(q2, m.at[0]), i = Math.min(q2.length - 2, Math.floor(n));
      m.at = [m.at[0], mix(m.at[1], mix(q2[i].y, q2[i + 1].y, n - i), ease(steps)), m.at[2]];
    }
    // How to be shorter: a little in the knees, the rest leaning.
    // (Turning round between the seats it is mostly the knees, or the head would sweep over them.)
    const turned = stair ? 0 : Math.max(narrow1 ? Math.abs(Math.sin(yaw * DEG)) : 0, clamp(Math.abs(dy) / 40, 0, 1)), knees = Math.min(m.duck * mix(0.45, 0.85, turned), mix(0.28, 0.46, turned));
    const sink = knees + 0.17 * m.give, up = !!stair && f[0] < 0, bend = leanTo((m.duck - knees) / k);
    const wantLean = bend + 0.12 * m.give + (stair && speed > 0.1 ? (up ? 0.15 : 0.05) : 0.03 * clamp(speed, 0, 1.5));
    lean += (wantLean - lean) * (hipY === null ? 1 : q(14));
    // The hips: as high as both planted legs allow.
    let y = m.at[1] + (HIP_Y - 0.02) * k - sink * (sink > 0 ? 1 : 0) - steps * mix(0.085 * (stair ? clamp(along(stair, m.at[0]) - 0.4, 0, 1) : 1), 0.03, upward) * (1 - still * 0.7) * k;
    for (const g of [L, R]) {
      const dx = g.p[0] - m.at[0], dz = g.p[2] - m.at[2], out = Math.max(0, Math.hypot(dx, dz) - 0.1045 * k);
      if (g.planted) y = Math.min(y, g.p[1] + Math.sqrt(Math.max(0.05, (LEG * k) ** 2 - out * out)) + LEG_Y * k + 0.02 * k);
    }
    hipY = hipY === null ? y - m.at[1] : hipY + (y - m.at[1] - hipY) * q(18);
    const hop = m.hop;
    if (hop > 0) for (const g of [L, R]) { g.p[1] += hop; g.toe += 0.5 * clamp(hop * 8, 0, 1); }
    const narrow = stair ? 0.3 : m.narrow ? 1 : m.duck > 0.25 ? 0.6 : 0;
    tuck += (narrow - tuck) * q(8);
    const back: V3 = [m.at[0] - f[0] * lean * 0.16 * k, m.at[1] + hipY + hop, m.at[2] - f[2] * lean * 0.16 * k];
    // A hand on the forward rail, a little ahead; it lets go where the rail ends.
    const r = m.cabin.stairs?.rail, hands: Body["hands"] = [null, null], hx = r ? m.at[0] + f[0] * mix(0.08, 0.22, upward) * k : 0;
    rail += ((r && stair && hx > r.from[0] - 0.06 && hx < r.to[0] + 0.12 ? 1 : 0) - rail) * q(7);
    if (r && rail > 0.01) {
      railSide = l[2] > 0 ? 1 : 0; // (whichever hand is by the forward rail)
      const x = clamp(hx, r.from[0], r.to[0]), y = mix(r.from[1], r.to[1], (x - r.from[0]) / (r.to[0] - r.from[0])) + 0.05; // (palm on top of it, the arm on the inside)
      hands[railSide ? 0 : 1] = { at: [x, y, r.z[1] - 0.045], w: ease(rail) };
    }
    // Arms swing against the legs.
    const reachF = (g: V3) => ((g[0] - m.at[0]) * f[0] + (g[2] - m.at[2]) * f[2] + 0.05 * k) / k, sw = mix(0.75, 0.4, steps);
    const body: Body = { hip: back, yaw, scale: k, lean, headPitch: m.headPitch, feet: [L.p, R.p], toes: [L.toe, R.toe], hands, swing: [reachF(L.p) * sw, reachF(R.p) * sw], tuck: stair ? Math.max(tuck, 0.7) : tuck };
    // Round what the head would meet (the ceiling's curve, a door frame, a headrest).
    if (m.cabin.room) {
      const to = clearHead(m.cabin.room, headOf(body, m.hat), away, k), w = q(30);
      away = { lean: mix(away.lean, to.lean, w), roll: mix(away.roll, to.roll, w), sink: mix(away.sink, to.sink, w) };
    }
    const g = figure(aside(body, away)), t = g.pose.turns;
    // Whatever happens (a turn on the spot, a pushed stick let go), no joint turns faster than a person's.
    if (was) for (const j of ["legL", "legR", "shinL", "shinR", "armL", "armR", "foreL", "foreR"] as const) {
      const most = LIVELY[j.slice(0, -1) as keyof typeof LIVELY] * m.dt, a = was[j], b = t[j];
      if (a && b) t[j] = [a[0] + clamp(b[0] - a[0], -most, most), a[1] + clamp(b[1] - a[1], -most, most)];
    }
    was = t;
    return g;
  };
}

// ---------------------------------------------------------------- moves with set key moments

interface Key {
  t: number;
  hip: V3;
  yaw: number;
  lean: number;
  l: V3;
  r: V3;
  hl?: V3;
  hr?: V3;
  /** How far sat down (the size and pose of sitting). */
  sit?: number;
  /** Lift the moving foot this much on the way here. */
  lift?: number;
  /** The right one, if not the same. */
  liftR?: number;
  /** Over a step's edge: up first and then across, or across and then down. */
  edge?: boolean;
}

/** The fastest a joint turns (radians a second): about a brisk stride's. */
const QUICK = { leg: 380 * DEG, shin: 480 * DEG, arm: 480 * DEG, fore: 560 * DEG };
/**
 * No flailing. When a foot (or hand) passes close by the hip (or shoulder), the turn that puts it
 * there flips from one side to the other in a frame or two, and the leg whips round (owner,
 * 22 Dec: climbing into the F-16). The whole move is worked out once, and where a joint would
 * turn faster than a person's it starts earlier and ends later instead, by the same amount.
 */
function steady(s: Script): Script {
  const n = Math.max(2, Math.ceil(s.dur * 60)), all = Array.from({ length: n + 1 }, (_, i) => s.at(i / n).pose.turns);
  const smooth: Record<string, [Float64Array, Float64Array]> = {};
  for (const j of ["legL", "legR", "shinL", "shinR", "armL", "armR", "foreL", "foreR"] as const) {
    const most = QUICK[j.slice(0, -1) as keyof typeof QUICK] * (s.dur / n);
    smooth[j] = [0, 1].map((c) => {
      const x = Float64Array.from(all, (t) => t[j]?.[c] ?? 0);
      for (let i = 1; i <= n; i++) x[i] -= Math.round((x[i] - x[i - 1]) / (2 * Math.PI)) * 2 * Math.PI;
      const a = x.slice(), b = x.slice();
      for (let i = 1; i <= n; i++) a[i] = clamp(a[i], a[i - 1] - most, a[i - 1] + most);
      for (let i = n - 1; i >= 0; i--) b[i] = clamp(b[i], b[i + 1] - most, b[i + 1] + most);
      // (Each keeps to the limit; so does the middle of the two. Then the corners are rounded.)
      const y = x.map((_, i) => (a[i] + b[i]) / 2), off = y.map((v, i) => Math.abs(v - x[i]));
      return y.map((v, i) => {
        let near = 0, sum = 0, w = 0;
        for (let q = -6; q <= 6; q++) { const o = clamp(i + q, 0, n), g = 7 - Math.abs(q); near = Math.max(near, off[o]); sum += y[o] * g; w += g; }
        return mix(v, sum / w, clamp(near * 8, 0, 1) * clamp(Math.min(i, n - i) / 6, 0, 1));
      });
    }) as [Float64Array, Float64Array];
  }
  return {
    dur: s.dur,
    at(u) {
      const g = s.at(u), f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), turns = { ...g.pose.turns };
      for (const j in smooth) turns[j as keyof typeof turns] = smooth[j].map((v) => mix(v[i], v[i + 1], f - i)) as [number, number];
      return { ...g, pose: { ...g.pose, turns } };
    },
  };
}

function play(keys: Key[], dur: number, m: SeatMove, roof?: (hip: V3) => number): Script {
  const fit = seatFit(m.seat, m.scale, m.hat), sat = seatPose(m.seat, m.scale, m.pilot, 0, m.hat);
  const ys = keys.map((k) => k.yaw); for (let i = 1; i < ys.length; i++) ys[i] = ys[i - 1] + turnBy(ys[i - 1], ys[i]);
  // Smooth through the keys (slopes that never overshoot).
  const curve = (v: number[], i: number, u: number) => {
    const d = (n: number) => (v[n + 1] - v[n]) / Math.max(1e-6, keys[n + 1].t - keys[n].t);
    const slope = (n: number) => { if (n <= 0 || n >= keys.length - 1) return 0; const a = d(n - 1), b = d(n); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
    const h = keys[i + 1].t - keys[i].t, a = slope(i) * h, b = slope(i + 1) * h, u2 = u * u, u3 = u2 * u;
    return v[i] * (2 * u3 - 3 * u2 + 1) + a * (u3 - 2 * u2 + u) + v[i + 1] * (3 * u2 - 2 * u3) + b * (u3 - u2);
  };
  const eyeOf = (g: Figure): V3 => g.eye;
  const body = (u: number): { b: Body; sit: number } => {
      const T = clamp(u, 0, 1); let i = 0;
      while (i < keys.length - 2 && T > keys[i + 1].t) i++;
      const a = keys[i], b = keys[i + 1], x = clamp((T - a.t) / Math.max(1e-6, b.t - a.t), 0, 1), e = ease(x);
      const step = (p: V3, q: V3, lift = b.lift ?? 0.09): V3 => { const far = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        const o = mix3(p, q, e); if (b.edge && Math.abs(q[1] - p[1]) > 0.03) o[1] = mix(p[1], q[1], ease(q[1] > p[1] ? x * 2 : x * 2 - 1)); o[1] += Math.sin(Math.PI * x) * lift * clamp((far - 0.04) / 0.12, 0, 1); return o; };
      const hold = (p?: V3, q?: V3): Hold | null => (p && q ? { at: mix3(p, q, e), w: 1 } : p ? { at: p, w: 1 - e } : q ? { at: q, w: e } : null);
      const sit = curve(keys.map((k) => k.sit ?? 0), i, x), hip: V3 = [0, 1, 2].map((n) => curve(keys.map((k) => k.hip[n]), i, x)) as V3;
      // (Bent far enough for the roof at every moment, not only at the keys.)
      let lean = curve(keys.map((k) => k.lean), i, x);
      if (roof && sit < 0.8) hip[1] = Math.min(hip[1], Math.max(roof(hip) + (lean2drop(1.05) - headTop(m.hat) + HIP_Y) * m.scale, (m.seat.hip as V3)[1] + 0.02));
      if (roof) lean = mix(under(hip[1], roof(hip), m, lean), lean, ease(sit * 16 - 15));
      return { b: { hip, yaw: curve(ys, i, x), scale: m.scale * mix(1, fit, clamp(sit * 2, 0, 1)), lean, feet: [step(a.l, b.l), step(a.r, b.r, b.liftR ?? b.lift)], hands: [hold(a.hl, b.hl), hold(a.hr, b.hr)] }, sit };
  };
  // Round what the head would meet on the way: worked out for the whole move, then smoothed.
  const N = Math.ceil(dur * 30), way: Aside[] = [];
  if (m.cabin.room) {
    let a = NOWHERE;
    for (let i = 0; i <= N; i++) { const { b } = body(i / N); way.push((a = clearHead(m.cabin.room, headOf(b, m.hat), a, b.scale))); }
  }
  const smooth = way.map((_, i) => { let w = 0; const s = { lean: 0, roll: 0, sink: 0 }; for (let q = -4; q <= 4; q++) { const g = 5 - Math.abs(q), o = way[clamp(i + q, 0, N)]; w += g; s.lean += o.lean * g; s.roll += o.roll * g; s.sink += o.sink * g; } return { lean: s.lean / w, roll: s.roll / w, sink: s.sink / w }; });
  return steady({
    dur,
    at(u) {
      const { b: b0, sit } = body(u); let b = b0;
      if (smooth.length) { const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), p = smooth[i], q = smooth[i + 1], t = f - i, w = 1 - ease((sit - 0.5) / 0.45); b = aside(b0, { lean: mix(p.lean, q.lean, t), roll: mix(p.roll, q.roll, t), sink: mix(p.sink, q.sink, t) }, w); }
      const g = figure(b);
      if (sit > 0.5) g.pose = blendPose(g.pose, sat, ease((sit - 0.5) * 2));
      return { ...g, eye: eyeOf(g) };
    },
  });
}
/** How far to lean for the top of the head to stay under a roof, with the hips at this height. */
function under(hip: number, roof: number, m: SeatMove, least = 0): number {
  return clamp(Math.max(least, leanTo((hip + (headTop(m.hat) - HIP_Y) * m.scale - roof) / m.scale)), 0, 1.15);
}
/** Hands resting on the thighs. */
function lap(hip: V3, yaw: number, k: number): { hl: V3; hr: V3 } {
  const f = ahead(yaw), l = leftOf(yaw), h = (s: number): V3 => [hip[0] + f[0] * 0.2 * k + l[0] * 0.12 * k * s, hip[1] + 0.1 * k, hip[2] + f[2] * 0.2 * k + l[2] * 0.12 * k * s];
  return { hl: h(1), hr: h(-1) };
}
/** Standing at p (feet), facing yaw. */
function stand(t: number, p: V3, yaw: number, k: number, lean = 0, sink = 0): Key {
  const l = leftOf(yaw), f = ahead(yaw), w = 0.09 * k, b = 0.05 * k;
  const foot = (s: number): V3 => [p[0] + l[0] * w * s - f[0] * b, p[1] + ANKLE * k, p[2] + l[2] * w * s - f[2] * b];
  return { t, hip: [p[0], p[1] + (HIP_Y - 0.02) * k - sink, p[2]], yaw, lean, l: foot(1), r: foot(-1) };
}
/** Sitting in the seat: the same place seatPose puts the hips and feet. */
function seated(t: number, m: SeatMove): Key {
  const s = m.seat, k = m.scale * seatFit(s, m.scale, m.hat), f = ahead(s.facing), l = leftOf(s.facing), given = m.pilot?.feet ?? s.feet;
  const foot = (i: number): V3 => (given ? (given[i] as V3) : [s.hip[0] + l[0] * 0.11 * k * (i ? -1 : 1) + f[0] * 0.47 * k, s.hip[1] - (s.floor ?? 0.5) + 0.09 * k, s.hip[2] + l[2] * 0.11 * k * (i ? -1 : 1) + f[2] * 0.47 * k]);
  return { t, hip: s.hip as V3, yaw: s.facing, lean: -s.rec, l: foot(0), r: foot(1), hl: m.pilot?.hands[0] as V3 | undefined, hr: m.pilot?.hands[1] as V3 | undefined, sit: 1 };
}

/** How high a foot comes up over the cushion on its way to the pedals (scale 1). */
const LIFT = 0.47;
/** In front of the hips, where a foot goes down before it slides to its pedal (scale 1). */
const SLOT = 0.36;
/** Behind the spot between the seats, where you turn to the front (m); more if you stoop. */
const TURN_BACK = 0.15;
function sit(m: SeatMove): Script {
  const foothold = (p: V3): V3 => { const a = ANKLE * m.scale, q = clearFoot(m.cabin.room, [p[0], p[1] - a, p[2]], ahead(m.seat.facing), m.scale); return [q[0], q[1] + a, q[2]]; };
  const k = m.scale, s = m.seat, end = seated(1, m), f = ahead(s.facing), from = m.from, hip = s.hip as V3, floor = hip[1] - (s.floor ?? 0.5);
  const head = m.cabin.floors?.length ? Math.min(...m.cabin.floors.filter((q) => from[0] >= q[0] - 0.05 && from[0] <= q[1] + 0.05 && from[2] >= q[2] - 0.05 && from[2] <= q[3] + 0.05).map((q) => q[5]), 99) : 99;
  // Under a low roof you are bent over the whole time.
  const tall = headTop(m.hat) * k + 0.03, low = clamp(tall - (head - from[1]), 0, 0.75), sink = Math.min(low * 0.45, 0.28), bent = leanTo((low - sink) / k);
  const start = stand(0, from, m.yaw, k, bent, sink), out: Key[] = [start];
  const flat = (p: V3, x: number, z: number): V3 => [x, p[1], z];
  const roof = Math.min(head, (s.headroom ?? 99) + 0.0) - 0.02, aisleY = from[1] + ANKLE * k, y = floor + ANKLE * k;
  const over = (h: V3) => mix(head, Math.min(head, s.headroom ?? 99), clamp(Math.hypot(h[0] - from[0], h[2] - from[2]) / 0.35, 0, 1)) - 0.02;
  const sd = Math.sign((hip[0] - from[0]) * leftOf(s.facing)[0] + (hip[2] - from[2]) * leftOf(s.facing)[2]) || 1; // 1: the seat is to your left
  const L = leftOf(s.facing), at = (side: number, fwd: number, up: number): V3 => [hip[0] + L[0] * side + f[0] * fwd, up, hip[2] + L[2] * side + f[2] * fwd];
  const both = (near: V3, far: V3) => (sd > 0 ? { l: near, r: far } : { l: far, r: near }), endFar = sd > 0 ? end.r : end.l, endNear = sd > 0 ? end.l : end.r;
  if (s.kind !== "pax") {
    // Forward between the seats as far as the console allows (0.44 m behind the hips), a step with each foot; bottom down onto the inner side of the
    // cushion; then one bent leg after the other up over its front corner and down to the pedals.
    // (Owner, 23 Dec: "unnatural leg stretching getting into seats": the feet used to stay behind.)
    const gap = Math.abs(hip[0]), zf = Math.max(from[2] + 0.02, hip[2] - 0.44), stay = (side: number): V3 => foothold([L[0] * side, aisleY, zf]);
    const n = stay(0.09 * sd), o = stay(-0.09 * sd), back0 = stand(0, [sd * 0.03, from[1], from[2] - TURN_BACK - Math.min(low, 0.5) * 0.3], 0, k), n0 = sd > 0 ? back0.r : back0.l;
    // (Turn to the front first, low, a step back from the headrests.)
    if (Math.abs(turnBy(m.yaw, 0)) > 20) out.push({ ...back0, t: 0.1, hip: [back0.hip[0], back0.hip[1] - Math.min(low, 0.5), back0.hip[2]], lean: leanTo(Math.max(0, low - 0.5) / k) });
    const up = Math.min(start.hip[1], floor + (HIP_Y - 0.05) * k), zs = Math.max(n[2], o[2]), at3 = (x: number, y: number, z: number): V3 => [x, y, z];
    // Each foot goes down on the floor in front of the seat, then slides under the panel to its pedal.
    const slot = (e: V3): V3 => [e[0], Math.min(e[1], y), Math.min(e[2], hip[2] + SLOT * k)], a1 = slot(endNear), a2 = slot(endFar);
    const over1 = (p: V3, q: V3): V3 => [mix(p[0], q[0], 0.55), floor + LIFT * k, hip[2] + 0.3 * k];
    const h1 = at3(sd * 0.03, up, (from[2] + zs) / 2), h2 = at3(sd * 0.06, up - 0.03 * k, zs + 0.03), h3 = at3(hip[0] - sd * gap * 0.42, hip[1] + 0.2 * k, hip[2] - 0.14), h4 = at3(hip[0] - sd * gap * 0.26, hip[1] + 0.07 * k, hip[2] - 0.084), h5 = at3(hip[0] - sd * gap * 0.06, hip[1] + 0.03 * k, hip[2]);
    out.push({ t: 0.22, hip: h1, yaw: 0, lean: under(h1[1], roof, m, 0.1), ...both(n, n0), lift: 0.06 });
    out.push({ t: 0.33, hip: h2, yaw: 0, lean: under(h2[1], roof, m, 0.12), ...both(n, o), lift: 0.06 });
    out.push({ t: 0.48, hip: h3, yaw: 0, lean: under(h3[1], roof, m, 0.42), ...both(n, o), ...lap(h3, 0, k), sit: 0.1 });
    out.push({ t: 0.58, hip: h4, yaw: 0, lean: under(h4[1], roof, m, 0.12), ...both(over1(n, a1), o), ...lap(h4, 0, k), sit: 0.3, lift: 0.02 });
    out.push({ t: 0.68, hip: h4, yaw: 0, lean: under(h4[1], roof, m, 0.12), ...both(a1, o), ...lap(h4, 0, k), sit: 0.4, lift: 0.02 });
    out.push({ t: 0.79, hip: h5, yaw: 0, lean: under(h5[1], roof, m, 0), ...both(mix3(a1, endNear, 0.5), over1(o, a2)), ...lap(h5, 0, k), sit: 0.5, lift: 0.02 });
    out.push({ t: 0.89, hip: h5, yaw: 0, lean: under(h5[1], roof, m, 0), ...both(endNear, a2), ...lap(h5, 0, k), sit: 0.55, lift: 0.02 });
    return play([...out, end], 3.2, m, over);
  }
  const front = (from[0] - hip[0]) * f[0] + (from[2] - hip[2]) * f[2];
  if (front > 0.25) {
    // In front of it (the Chinook's side seats): turn your back to it, and down.
    const feet = { l: at(0.11 * k, 0.47 * k, y), r: at(-0.11 * k, 0.47 * k, y) }, up = at(0, 0.45 * k, 0), mid = at(0, 0.2 * k, hip[1] + 0.2 * k);
    out.push({ ...stand(0.4, [up[0], floor, up[2]], s.facing, k, bent, sink), ...feet });
    out.push({ t: 0.72, hip: mid, yaw: s.facing, lean: under(mid[1], roof, m, 0.6), ...feet, ...lap(mid, s.facing, k), sit: 0.2 });
    return play([...out, end], 2.0, m, over);
  }
  // Beside the seat, facing the way it does; bottom sideways onto the cushion; then slide in with
  // one leg after the other (under the table, if there is one).
  const far = Math.abs((hip[0] - from[0]) * L[0] + (hip[2] - from[2]) * L[2]), near = Math.min(far, 0.44), here = at(-sd * near, 0, from[1]);
  if (Math.abs(turnBy(m.yaw, s.facing)) > 20 || far - near > 0.05) {
    const g = stand(0.24, here, s.facing, k, bent, sink);
    out.push({ ...g, l: foothold(g.l), r: foothold(g.r) }); // (toes clear of a raised floor's edge)
  }
  const floorHere = (side: number) => (far - side > 0.02 && side > 0.3 ? aisleY : y);
  const h1 = at(-sd * near * 0.72, -0.02, hip[1] + 0.27 * k), h2 = at(-sd * near * 0.42, 0, hip[1] + 0.04 * k), h3 = at(-sd * near * 0.1, 0, hip[1]);
  // (Up from a lower aisle, the foot has to clear the edge.)
  const over1 = Math.max(0.05, y - aisleY > 0.03 ? y - aisleY + 0.07 : 0);
  const foot = (side: number, fwd: number): V3 => foothold(place(side, fwd));
  const place = (side: number, fwd: number): V3 => {
    const p = at(-sd * side, fwd, floorHere(side)), e = m.cabin.ledge;
    if (!e) return p;
    // (Not half on the edge of the raised floor: all of the foot up on it, or down in the aisle.)
    const x = Math.abs(p[0]), low = x < e + 0.01;
    return [Math.sign(p[0] || 1) * (low ? Math.min(x, e - 0.06) : Math.max(x, e + 0.08)), low ? aisleY : y, p[2]];
  };
  out.push({ t: 0.46, hip: h1, yaw: s.facing, lean: under(h1[1], roof, m, 0.5), ...both(foot(near + 0.04, 0.28 * k), foot(near + 0.17, 0.2 * k)), lift: over1 + 0.01 });
  out.push({ t: 0.64, hip: h2, yaw: s.facing, lean: under(h2[1], roof, m, 0.34), ...both(foot(near * 0.45, 0.42 * k), foot(near + 0.1, 0.24 * k)), ...lap(h2, s.facing, k), sit: 0.2, lift: 0.05, edge: true });
  out.push({ t: 0.83, hip: h3, yaw: s.facing, lean: under(h3[1], roof, m, 0.14), ...both(endNear, foot(near * 0.62, 0.46 * k)), ...lap(h3, s.facing, k), sit: 0.55, lift: 0.03, edge: true });
  // (The last foot slides in: lifted, the thigh would go up into the table.)
  return play([...out, { ...end, lift: 0.02, edge: true }], 2.2, m, over);
}

/** The same thing on the playne's other side. */
const flip = (p: number[]): V3 => [-p[0], p[1], p[2]];
const flipSeat = (s: CabinSeat): CabinSeat => ({ ...s, hip: flip(s.hip), facing: -s.facing || 0, feet: s.feet && [flip(s.feet[1]), flip(s.feet[0])] });
function flipFigure(g: Figure): Figure {
  const turns: Pose["turns"] = {};
  for (const [j, t] of Object.entries(g.pose.turns)) turns[j.replace(/[LR]$/, (c) => (c === "L" ? "R" : "L")) as keyof Pose["turns"]] = [t[0], -t[1]];
  return { ...g, root: flip(g.root), yaw: -g.yaw, eye: flip(g.eye), pose: { ...g.pose, turns, feet: g.pose.feet && [g.pose.feet[1], g.pose.feet[0]] } };
}

function climb(m: SeatMove): Script {
  if (m.cabin.door.right) {
    const door = { ...m.cabin.door, right: false }, s = climb({ ...m, cabin: { ...m.cabin, door, seats: m.cabin.seats.map(flipSeat) }, seat: flipSeat(m.seat), from: flip(m.from), yaw: -m.yaw });
    return { dur: s.dur, at: (u) => flipFigure(s.at(u)) };
  }
  const k = m.scale, end = seated(1, m), ladder = m.cabin.door.ladder, keys: Key[] = [stand(0, m.from, m.yaw, k)];
  const A = ANKLE * k;
  if (ladder) {
    // Facing the playne: hands and feet up the rungs in turn, a leg over the rail, stand on the
    // seat, turn to the front, and down.
    const R = ladder.rungs as V3[], n = R.length, z = ladder.z, rail = ladder.rail as V3, w = 0.11, out = 0.34 * k;
    const foot = (i: number, sd: number): V3 => (i < 0 ? [R[0][0] + 0.3, A, z + sd * w] : [R[i][0] + 0.07 * k, R[i][1] + A, z + sd * w]);
    // (Facing the playne from its left, your left hand is toward the nose.)
    const hold = (y: number, sd: number, x = 9): V3 => { for (const r of R) if (r[1] >= y - 0.12) return [r[0] + 0.02, r[1] + 0.02, z + sd * 0.15]; if (x - rail[0] > 0.62 * k) return [R[n - 1][0] - 0.02, R[n - 1][1] + 0.05, z + sd * 0.19]; return [rail[0], rail[1] + 0.02, z + sd * 0.17]; };
    const base = stand(0.1, [R[0][0] + 0.36 * k, 0, z], 90, k, 0.05);
    base.hl = hold(1.25 * k, 1); base.hr = hold(1.05 * k, -1);
    keys.push(base);
    const last = n - 1, T0 = 0.1, T1 = 0.6;
    // (The left foot ends on the top rung, so the right one, on the inside once you turn to the
    // front, goes over the edge first and the legs never cross.)
    for (let i = 0; i <= last; i++) {
      const left = (last - i) % 2 === 0, l = foot(left ? i : i - 1, 1), r = foot(left ? i - 1 : i, -1), t = T0 + ((T1 - T0) * (i + 1)) / (last + 1);
      const yb = R[i][1], hy = yb - (i ? 0.1 : 0.16) + (HIP_Y - 0.1) * k, x = R[i][0] + out;
      const grip = (sd: number, y: number) => hold(y, sd, x);
      keys.push({ t, hip: [x, hy, z], yaw: 90, lean: 0.14, l, r, hl: grip(1, hy + (left ? 0.3 : 0.5) * k), hr: grip(-1, hy + (left ? 0.5 : 0.3) * k), lift: 0.05 });
    }
    const seat = m.seat.hip as V3, pan = seat[1] - 0.06, S = (sd: number, dz: number): V3 => [sd * 0.15, pan + A, seat[2] + dz], S2: V3 = [-0.1, pan + A, seat[2] + 0.28];
    const rl = (dz: number): V3 => [rail[0], rail[1] + 0.02, z + dz], rr = (dz: number): V3 => [-rail[0], rail[1] + 0.02, z + dz];
    const tall = pan + (HIP_Y - 0.12) * k, over = rail[1] + 0.12 + A, high = R[last][1] + (HIP_Y - 0.12) * k, stay = foot(last, 1);
    const near = R[last][0];
    keys.push({ t: 0.67, hip: [near + 0.06, high, z], yaw: 84, lean: 0.55, l: stay, r: foot(last - 1, -1), hl: rl(0.3), hr: rl(-0.2) });
    keys.push({ t: 0.72, hip: [near - 0.08, high, z - 0.02], yaw: 74, lean: 0.62, l: stay, r: [rail[0] + 0.03, over, z - 0.02], hl: rl(0.34), hr: rl(-0.22), lift: 0.16 });
    keys.push({ t: 0.775, hip: [0.5, Math.max(tall, rail[1] + 0.32 * k), z - 0.03], yaw: 56, lean: 0.66, l: stay, r: S2, hl: rl(0.36), hr: rr(0.3), lift: 0.03 });
    keys.push({ t: 0.835, hip: [0.2, tall + 0.03, seat[2] + 0.14], yaw: 26, lean: 0.46, l: [rail[0] + 0.02, over, z + 0.2], r: S2, hl: rl(0.42), hr: rr(0.34), lift: 0.04 });
    keys.push({ t: 0.885, hip: [0.05, tall - 0.04, seat[2] + 0.12], yaw: 8, lean: 0.4, l: S(1, 0.3), r: S2, hl: rl(0.3), hr: rr(0.3), lift: 0.03 });
    keys.push({ t: 0.945, hip: [0, seat[1] + 0.3 * k, seat[2] - 0.02], yaw: 0, lean: 0.35, l: mix3(S(1, 0.3), end.l, 0.85), r: mix3(S(-1, 0.3), end.r, 0.85), hl: rl(0.1), hr: rr(0.1), sit: 0.3, lift: 0.02 });
    return play([...keys, end], 7.6, m, (h) => (h[0] < 0.5 ? mix(3.5, 3.2, clamp((h[0] - 0.12) / 0.2, 0, 1)) : mix(3.2, 3.9, clamp((h[0] - 1.0) / 0.25, 0, 1))));
  }
  // The Cessna: beside the door, the near foot onto the cabin floor, bottom onto the seat, pull
  // the other leg in. (Out: the same the other way.)
  const e = m.cabin.door.entry!, P = m.cabin.seats.find((s) => s.kind !== "pax" && s.hip[0] > 0)!.hip as V3, fl = e.floor + 0.015 + A, H = (HIP_Y - 0.03) * k;
  const g = e.foot as V3, IN = (m.cabin.seats.find((s) => s.kind === "pilot")!.headroom ?? 9) - 0.025, WING = IN + 0.045;
  const by = stand(0.2, [g[0], 0, g[2]], 18, k, under(H, WING, m, 0.08));
  // (Feet well forward, so the knees stay low and pass under the control wheel.)
  const inR: V3 = [e.sill - 0.23, fl, P[2] + 0.3], inL: V3 = [e.sill - 0.14, fl, P[2] + 0.6], post = e.post as V3, rear = e.rear as V3, stepUp: V3 = [e.step[0], e.step[1] + A, e.step[2]], chestR: V3 = [P[0] + 0.02, P[1] + 0.36, P[2] + 0.22];
  by.hr = post;
  const small = k < 0.9, seatY = P[1];
  keys.push(by);
  if (small) keys.push({ t: 0.34, hip: [g[0] - 0.02, e.step[1] + H - 0.05, g[2] - 0.12], yaw: 18, lean: under(e.step[1] + H - 0.05, WING, m, 0.25), l: by.l, r: stepUp, hr: post, hl: rear, lift: 0.12 });
  const y1 = small ? e.step[1] + H - 0.06 : H - 0.02, y2 = seatY + 0.08, zh = small ? g[2] - 0.05 : g[2] - 0.12, hold = small ? { hl: rear } : {}, l = small ? stepUp : by.l;
  // The right foot goes up outside the door frame, then in over the sill (straight in, foot and shin went
  // through its edge), well forward and with the back fairly straight, or the knee is at the chest; then
  // the bottom onto the seat. (The left hand stays by the side, then goes to the lap: holding the post
  // behind, the arm was stretched out behind the back. Owner, 23 Dec: "unnatural leg stretching".)
  if (!small) keys.push({ t: 0.3, hip: [g[0], y1, zh], yaw: 17, lean: under(y1, WING, m, 0.1), l, r: [e.sill + 0.28, fl - 0.22, g[2] + 0.16], hr: post, lift: 0.02 });
  keys.push({ t: small ? 0.42 : 0.38, hip: [g[0] - 0.03, y1, zh], yaw: 16, lean: under(y1, IN, m, small ? 0.3 : 0.18), l, r: [e.sill + 0.18, fl + 0.1, small ? P[2] + 0.2 : P[2] + 0.4], hr: post, ...hold, lift: 0.03 });
  keys.push({ t: 0.47, hip: [g[0] - 0.07, y1, zh], yaw: 14, lean: under(y1, IN, m, small ? 0.42 : 0.3), l, r: small ? inR : [e.sill - 0.2, fl, P[2] + 0.5], hr: post, ...hold, lift: 0.05 });
  keys.push({ t: 0.6, hip: [e.sill - 0.04, y2, P[2] + 0.02], yaw: 8, lean: under(y2, IN, m, small ? 0.5 : 0.34), l: [g[0] - 0.12, Math.max(A + 0.16, seatY - LEG * k * 0.96), g[2] + 0.12], r: [e.sill - 0.25, fl, P[2] + 0.52], hr: chestR, hl: lap([e.sill - 0.04, y2, P[2] + 0.02], 0, k).hl, sit: 0.25, lift: 0.01 });
  keys.push({ t: 0.67, hip: [(e.sill + P[0]) / 2 + 0.04, seatY + 0.06, P[2]], yaw: 7, lean: under(seatY + 0.06, IN, m, 0.42), l: [e.sill + 0.2, fl + 0.12, P[2] + 0.26], r: [e.sill - 0.27, fl, P[2] + 0.56], hr: chestR, hl: lap([(e.sill + P[0]) / 2 + 0.04, seatY + 0.06, P[2]], 0, k).hl, sit: 0.4, lift: 0.02 });
  keys.push({ t: 0.72, hip: [P[0] + 0.12, seatY + 0.03, P[2] - 0.01], yaw: 6, lean: under(seatY + 0.03, IN, m, 0.3), l: [e.sill, fl + 0.15, P[2] + 0.2], r: [e.sill - 0.3, fl, P[2] + 0.62], hr: chestR, hl: lap([P[0] + 0.12, seatY + 0.03, P[2] - 0.01], 0, k).hl, sit: 0.5, lift: 0.02 });
  const p5: V3 = [P[0] + 0.04, seatY + 0.02, P[2]];
  keys.push({ t: 0.84, hip: p5, yaw: 2, lean: under(seatY + 0.02, IN, m, 0.12), l: inL, r: [e.sill - 0.34, fl, P[2] + 0.62], ...lap(p5, 0, k), sit: 0.5, lift: 0.08 });
  const roof = (h: V3) => (h[0] > e.sill + 0.12 ? WING : IN);
  if (m.seat.kind === "pax") {
    // The back seats: a foot in and leaning in; the squeeze past the front seat (which on
    // the real one slides out of the way) isn't shown: the next moment you are sitting.
    const in1: V3 = [e.sill - 0.08, fl, P[2] - 0.16], hip: V3 = [g[0] + 0.02, H - 0.03, g[2] - 0.06];
    const near = stand(0.35, [g[0] + 0.06, 0, g[2] - 0.04], 40, k, under(H, WING, m, 0.1)), lean = { ...near, t: 1, hip, yaw: 48, lean: under(hip[1], WING, m, 0.5), r: in1, hr: [e.sill, e.floor + 0.72, P[2] + 0.3] as V3, hl: rear, lift: 0.3 };
    const go = play([stand(0, m.from, m.yaw, k), near, lean], 1.5, m, roof), there = play([{ ...end, t: 0 }, end], 1, m).at(1);
    return { dur: 1.8, at: (u) => (u < 0.86 ? go.at(u / 0.86) : there) };
  }
  if (m.seat.hip[0] < 0) {
    // On across to the other front seat.
    for (const q of keys) q.t *= 0.72;
    const h: V3 = [0, P[1] + 0.05, P[2] - 0.02], z = P[2] + 0.47;
    keys.push({ t: 0.8, hip: h, yaw: 0, lean: under(h[1], IN - 0.02, m, 0.3), l: [0.1, fl, z], r: [-0.1, fl, z], ...lap(h, 0, k), sit: 0.5, lift: 0.04, liftR: 0.3 });
    end.lift = 0.3; end.liftR = 0.04;
    return play([...keys, end], 4.6, m, roof);
  }
  return play([...keys, end], 3.4, m, roof);
}

// ---------------------------------------------------------------- jumping

/** Two feet pushing off, knees coming up at the top, legs reaching for the ground, knees giving. */
function jump(o: { vy: number; speed: number; phase: number; give: number; crouch: number }): Pose {
  const turns: Pose["turns"] = {}, run = clamp(o.speed / 3, 0, 1), sink = Math.max(o.crouch, o.give);
  if (o.crouch > 0 || o.give > 0) {
    // On the ground: bend at the hips and knees; the arms go back before, down after.
    const walk = standPose({ speed: o.speed, phase: o.phase, airborne: false });
    const bend = Math.acos(clamp(1 - (0.27 * sink) / (THIGH + SHIN_LEN), -1, 1));
    const legs = (s: "L" | "R") => { turns[`leg${s}`] = [-bend * 1.08, 0]; turns[`shin${s}`] = [bend * 2, 0]; };
    legs("L"); legs("R");
    turns.torso = [0.38 * sink, 0]; turns.head = [-0.26 * sink, 0];
    const a = o.crouch > 0 ? 0.7 * o.crouch : -0.45 * o.give;
    turns.armL = [a, ARM_OUT * DEG]; turns.armR = [a, -ARM_OUT * DEG]; turns.foreL = [-0.5 * sink, 0]; turns.foreR = [-0.5 * sink, 0];
    return blendPose(walk, { turns, drop: 0.27 * sink }, sink);
  }
  // u: 1 pushing off, 0 at the top, -1 coming down.
  const u = clamp(o.vy / 3.4, -1, 1), top = 1 - Math.abs(u), split = run * 0.55 * (0.4 + 0.6 * top), lead = Math.sin(o.phase) > 0 ? 1 : -1;
  const thigh = 0.12 + 0.62 * top + (u < 0 ? 0.22 * -u : 0), shin = 0.18 + 1.0 * top + (u < 0 ? 0.24 * -u : 0);
  for (const [s, sg] of [["L", 1], ["R", -1]] as const) {
    turns[`leg${s}`] = [-(thigh + split * lead * sg), 0.04 * sg];
    turns[`shin${s}`] = [Math.max(0.1, shin - split * lead * sg * 0.5), 0];
    // Arms swing up with the push, and come out for balance on the way down.
    turns[`arm${s}`] = [mix(-0.35, -1.15, clamp(u + 0.7, 0, 1)) + split * lead * sg * 0.8, sg * mix(0.75, 0.3, clamp(u + 0.6, 0, 1))];
    turns[`fore${s}`] = [-0.55 - 0.25 * top, 0];
  }
  turns.torso = [0.06 + 0.12 * top + (u < 0 ? 0.08 * -u : 0) + 0.08 * run, 0];
  turns.head = [-0.08 * top, 0];
  const point = 0.65 * Math.max(0, u) + 0.35 * top - 0.05;
  return { turns, drop: 0, feet: [point, point] };
}

export const MOVES: Moves | null = { walk: walker, sit, climb, jump };
