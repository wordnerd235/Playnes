// Test3's body movement (replaces src/avatar/moves.ts in that build): the feet are put down on real
// places (the floor, each tread of the steps, each rung of the ladder) and the legs, arms and hips
// follow, instead of swinging to and fro while the body slides along.
//
// Everything is worked out in the playne's frame (x left, y up, z to the nose, metres).

import type { CabinRig, CabinSeat } from "../data/rigTypes.ts";
import type { Figure, Moves, Script, SeatMove, WalkMoment } from "../avatar/moves.ts";
import { blendPose, headTop, reach, reachHeld, type Pose, type Turn, type V3 } from "../avatar/pose.ts";
import { seatFit, seatPose } from "../avatar/cabin.ts";
import { clearFoot, clearHead, gapAt, NOWHERE, type Aside } from "./room.ts";
import { gait, stepLength } from "./gait.ts";
import { ARM_OUT, EYE_IN_HEAD, FORE_LEN, JOINTS, LEAN_DROP, PALM, SHIN_LEN } from "./rig.ts";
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
  /** The head turned to its left (radians). */
  look?: number;
}
/** `grip`: the fingers close on it from above: how far the wrist bends back (radians), and how the
 *  thing held slopes (up ahead of you: +). Then `at` is the middle of what is held.
 *  `rail`: which way a handrail runs, the way you face: the hand lies over it, fingers forward and round it.
 *  `sure`: 0..1, how exactly the hand gets there (1 = as when seated, sitPose). */
type Hold = { at: V3; w: number; grip?: [number, number]; rail?: V3; free?: boolean; sure?: number };

/** The middle of what a closed hand holds, from the wrist, and from the elbow to the wrist. */
const GRIP: V3 = [0.036, -0.082, 0.004], WRIST = 0.2512;

type M3 = [V3, V3, V3];
const mul3 = (a: M3, b: M3): M3 => a.map((q) => [0, 1, 2].map((c) => q[0] * b[0][c] + q[1] * b[1][c] + q[2] * b[2][c])) as M3;
const turned3 = (a: M3, p: V3): V3 => a.map((q) => q[0] * p[0] + q[1] * p[1] + q[2] * p[2]) as V3;
/** A joint's turn, as the model does it: about X, then about Z (and a wrist about the forearm first). */
const joint3 = (x: number, z: number, y = 0): M3 => {
  const c = Math.cos(x), s = Math.sin(x), C = Math.cos(z), S = Math.sin(z), m: M3 = [[C, -S * c, S * s], [S, C * c, -C * s], [0, s, c]];
  return y ? mul3(m, [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]]) : m;
};

const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A turn as the joints do it (about X, then Z, and about the limb itself first), from its three axes. */
const turnsOf = (x: V3, y: V3, z: V3): V3 => { const s = y[1] < -1e-6 ? -1 : 1; return [Math.atan2(y[2], s * Math.hypot(y[0], y[1])), Math.atan2(-y[0] * s, y[1] * s), Math.atan2(-x[2] * s, z[2] * s)]; };
/**
 * An arm reaching for a point (from the shoulder, in the chest's frame) as a person's does: the elbow
 * is a plain hinge, and hangs down, a little out and back; the upper arm turns about itself to let it.
 * (Until 26 Dec 2026 the elbow could only move in the plane straight ahead of the shoulder: with a hand
 * on a handrail close by it stuck out behind the back. Owner: "Unnatural bending.")
 */
function armTo(p: V3, sg: number, low: number): { arm: V3; bend: number; fore: M3 } {
  const far = Math.hypot(...p) || 1e-6, d = clamp(far, Math.abs(UPPER - low) + 0.02, UPPER + low - 0.002), n = unit3(p);
  const a = (UPPER * UPPER + d * d - low * low) / (2 * UPPER * d), h = Math.sqrt(Math.max(0, 1 - a * a));
  // (Which way the elbow goes: down; but back when the arm itself hangs down, or it has no way to go and darts about.)
  const pole = mix3([0.5 * sg, -1, -0.45], [0.35 * sg, 0.3, -1], ease(clamp((-n[1] - 0.15) / 0.7, 0, 1))), on = dot3(pole, n);
  const e = unit3([pole[0] - n[0] * on, pole[1] - n[1] * on, pole[2] - n[2] * on]);
  const u: V3 = [n[0] * a + e[0] * h, n[1] * a + e[1] * h, n[2] * a + e[2] * h]; // the upper arm
  const v = unit3([n[0] * d - u[0] * UPPER, n[1] * d - u[1] * UPPER, n[2] * d - u[2] * UPPER]), c = clamp(dot3(u, v), -1, 1), z = unit3([v[0] - u[0] * c, v[1] - u[1] * c, v[2] - u[2] * c]);
  const y: V3 = [-u[0], -u[1], -u[2]], x = cross3(y, z), bend = Math.acos(c), arm = turnsOf(x, y, z);
  return { arm, bend: -bend, fore: mul3([[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]], joint3(-bend, 0)) };
}

/**
 * Part of the way from one way of holding the upper arm to another, as one turn of the whole shoulder. (Angle by angle,
 * an arm passing straight ahead, where two of the three mean the same, went to and fro: 26 Dec 2026.)
 */
type Quat = [number, number, number, number];
const quatOf = ([x, z, y]: V3): Quat => {
  const a = Math.cos(x / 2), b = Math.sin(x / 2), c = Math.cos(z / 2), d = Math.sin(z / 2), e = Math.cos(y / 2), f = Math.sin(y / 2);
  const q: Quat = [c * b, d * b, d * a, c * a]; // Z, then X...
  return [q[0] * e - q[2] * f, q[1] * e + q[3] * f, q[2] * e + q[0] * f, q[3] * e - q[1] * f]; // ...then Y
};
function shoulderBetween(from: V3, to: V3, part: number): V3 {
  const p = quatOf(from), q = quatOf(to), g = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1, on = Math.acos(clamp((p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]) * g, -1, 1)), sn = Math.sin(on);
  const u = sn < 1e-4 ? 1 - part : Math.sin((1 - part) * on) / sn, v = (sn < 1e-4 ? part : Math.sin(part * on) / sn) * g;
  const m = p.map((w, i) => w * u + q[i] * v), n = Math.hypot(...m) || 1, [x, y, z, w] = m.map((a) => a / n);
  return turnsOf([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]);
}
/** How far apart they are (radians). */
const shoulderApart = (a: V3, b: V3) => { const p = quatOf(a), q = quatOf(b); return 2 * Math.acos(clamp(Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]), 0, 1)); };

/** Between the two ways an arm reaches. */
const sure = (a: [Turn, Turn], b: [Turn, Turn] | null, t: number): [Turn, Turn] => (b ? [[mix(a[0][0], b[0][0], t), mix(a[0][1], b[0][1], t)], [mix(a[1][0], b[1][0], t), 0]] : a);
/** The body with its feet and hands where they are asked to be. */
export function figure(b: Body): Figure {
  const k = b.scale, root: V3 = [b.hip[0], b.hip[1] - HIP_Y * k, b.hip[2]], f = ahead(b.yaw), l = leftOf(b.yaw);
  const local = (p: V3): V3 => { const dx = p[0] - root[0], dz = p[2] - root[2]; return [(dx * l[0] + dz * l[2]) / k, (p[1] - root[1]) / k, (dx * f[0] + dz * f[2]) / k]; };
  const turns: Pose["turns"] = {}, curl = b.lean > 0 ? b.lean * 0.4 : 0, base = b.lean - curl;
  const roll = b.roll ?? 0, cr = Math.cos(roll), sr = Math.sin(roll);
  turns.torso = [b.lean, roll];
  turns.head = [-b.lean * (b.lean > 0 ? 0.7 : 0.85) + (b.headPitch ?? 0), -roll * 0.8];
  let wrists: [V3, V3] | undefined;
  const twist: V3 = [0, 0, b.look ?? 0];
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
    // Close in, for a tight place: arms hanging loosely just in front, elbows a little bent.
    if (tuck > 0.01) {
      arm = [mix(sw, sw * 0.35 - 0.1, tuck) - b.lean * 0.75, mix(sg * ARM_OUT * DEG - roll, sg * 4 * DEG - roll, tuck)];
      fore = [mix(-0.2 - Math.max(0, -sw) * 0.5, -0.42, tuck), 0];
      twist[i] = -sg * 0.45 * tuck;
    } else arm[0] -= b.lean * 0.75; // (Arms hang down even when the body leans over.)
    const h = b.hands?.[i];
    if (h && h.w > 0) {
      const c = Math.cos(b.lean), n = Math.sin(b.lean), o: V3 = [aj[0], aj[1] - CHEST, aj[2] - CHEST_Z];
      const to = (p0: V3, len: number) => {
        const dy = p0[1] - T[1], p: V3 = [p0[0] * cr + dy * sr, T[1] - p0[0] * sr + dy * cr, p0[2]], y = p[1] - chest[1], z = p[2] - chest[2];
        const q: V3 = [p[0], y * c + z * n, -y * n + z * c];
        return h.rail || h.free ? armTo([q[0] - o[0], q[1] - o[1], q[2] - o[2]], sg, len) : sure(reach(o, q, UPPER, len, false), h.sure ? reachHeld(o, q, UPPER, len) : null, h.sure ?? 0);
      };
      const at = local(h.at), first = to(at, FORE_LEN);
      let a1: number[], a2: number[];
      if (!Array.isArray(first)) {
        let got = first;
        if (h.rail) {
          // The hand lies over the rail, fingers forward and round its far side, as far as the wrist comfortably turns.
          const t = unit3([h.rail[0] * l[0] + h.rail[2] * l[2], h.rail[1], h.rail[0] * f[0] + h.rail[2] * f[2]]), down = unit3([-t[0] * -t[1], -1 + t[1] * t[1], t[2] * t[1]]), side = cross3(t, down);
          const out = side[0] * sg > 0 ? side : (side.map((q) => -q) as V3), hand = unit3([0, 1, 2].map((q) => t[q] * 0.78 + out[q] * 0.62) as V3), X = down.map((q) => -sg * q) as V3, Y = hand.map((q) => -q) as V3, Z = cross3(X, Y);
          const G: V3 = [-sg * GRIP[0], GRIP[1], GRIP[2]], back = joint3(b.lean, roll);
          let H: M3 = [[X[0], Y[0], Z[0]], [X[1], Y[1], Z[1]], [X[2], Y[2], Z[2]]], w: V3 = [0, 0, 0];
          for (let q = 0; q < 4; q++) {
            const d = turned3(H, G);
            got = to([at[0] - d[0], at[1] - d[1], at[2] - d[2]], WRIST) as typeof first;
            const F = mul3(back, got.fore), M = mul3([0, 1, 2].map((q2) => [F[0][q2], F[1][q2], F[2][q2]]) as M3, H);
            w = [clamp(Math.asin(clamp(M[2][1], -1, 1)), -0.4, 0.4), clamp(Math.atan2(-M[0][1], M[1][1]) * sg, -0.6, 0.8) * sg, clamp(Math.atan2(-M[2][0], M[2][2]), -1.45, 1.45)];
            H = mul3(F, joint3(...w));
          }
          (wrists ??= [[0, 0, 0], [0, 0, 0]])[i] = w.map((v) => v * h.w) as V3;
        }
        a1 = got.arm; a2 = [got.bend, 0];
      } else [a1, a2] = first;
      if (h.grip) {
        // The hand lies over what it holds, as far as the wrist bends; the arm brings the wrist there.
        const G: V3 = [-sg * GRIP[0], GRIP[1], GRIP[2]], back = joint3(b.lean, roll);
        let H = joint3(-h.grip[1], sg * h.grip[0]), w: V3 = [0, 0, 0];
        for (let q = 0; q < 3; q++) {
          const d = turned3(H, G);
          [a1, a2] = to([at[0] - d[0], at[1] - d[1], at[2] - d[2]], WRIST) as [Turn, Turn];
          const F = mul3(back, mul3(joint3(a1[0], a1[1]), joint3(a2[0], a2[1]))), M = mul3([0, 1, 2].map((q2) => [F[0][q2], F[1][q2], F[2][q2]]) as M3, H);
          w = [clamp(Math.asin(clamp(M[2][1], -1, 1)), -0.85, 0.85), clamp(Math.atan2(-M[0][1], M[1][1]) * sg, -0.7, 1.25) * sg, clamp(Math.atan2(-M[2][0], M[2][2]), -1.2, 1.2)];
          H = mul3(F, joint3(...w));
        }
        (wrists ??= [[0, 0, 0], [0, 0, 0]])[i] = w.map((v) => v * h.w) as V3;
      }
      if (a1.length > 2) { const m = shoulderBetween([arm[0], arm[1], twist[i]], a1 as V3, h.w); arm = [m[0], m[1]]; twist[i] = m[2]; }
      else arm = [mix(arm[0], a1[0], h.w), mix(arm[1], a1[1], h.w)];
      fore = [mix(fore[0], a2[0], h.w), mix(fore[1], a2[1], h.w)];
    }
    turns[`arm${s}`] = arm;
    turns[`fore${s}`] = fore;
  }
  const up = JOINTS.head[1] - CHEST, hz = JOINTS.head[2] - CHEST_Z;
  const c = Math.cos(b.lean), n = Math.sin(b.lean), neckY = chest[1] + up * c - hz * n, neckZ = chest[2] + up * n + hz * c;
  const ez = neckZ + EYE_IN_HEAD[2], ex = -(neckY - T[1]) * sr, ey = T[1] + (neckY - T[1]) * cr + EYE_IN_HEAD[1];
  return { root, yaw: b.yaw, scale: k, pose: { turns, drop: 0, feet: foot, hands: wrists, twist }, eye: [root[0] + (f[0] * ez + l[0] * ex) * k, root[1] + ey * k, root[2] + (f[2] * ez + l[2] * ex) * k] };
}

/** Where a shoulder is, for hips at `hip` (0: the left one). */
function shoulderOf(hip: V3, yaw: number, k: number, lean: number, i: number): V3 {
  const f = ahead(yaw), l = leftOf(yaw), base = lean > 0 ? lean * 0.6 : lean, aj = i === 0 ? JOINTS.armL : JOINTS.armR, cy = aj[1] - CHEST, cz = aj[2] - CHEST_Z;
  const y = JOINTS.torso[1] + CHEST * Math.cos(base) - CHEST_Z * Math.sin(base) + cy * Math.cos(lean) - cz * Math.sin(lean);
  const z = JOINTS.torso[2] + CHEST * Math.sin(base) + CHEST_Z * Math.cos(base) + cy * Math.sin(lean) + cz * Math.cos(lean);
  return [hip[0] + (f[0] * z + l[0] * aj[0]) * k, hip[1] + y * k, hip[2] + (f[2] * z + l[2] * aj[0]) * k];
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
function footPhase(s: number, odd: number, ON: number, OFF: number): { from: number; to: number; t: number } {
  const j = Math.floor((s + ON - odd) / 2) * 2 + odd, d = s - j;
  if (d <= OFF) return { from: j, to: j, t: 0 };
  return { from: j, to: j + 2, t: (d - OFF) / (2 - ON - OFF) };
}

/** A hand on a handrail: the hold it is on (counted like the steps), where that is, where the next one is, how firmly (w) it holds. */
interface Grip { n: number; at: V3 | null; to: V3 | null; w: number }
/** A foot on the floor: where it stands, and (t below 1) from where to where it is stepping. */
interface FloorFoot { at: V3; from: V3; to: V3; t: number; dur: number }
/** Each limb: its two joints, and which hand (0, 1) is at its end. */
const LIMBS: ["legL" | "legR" | "armL" | "armR", "shinL" | "shinR" | "foreL" | "foreR", number][] = [["legL", "shinL", -1], ["legR", "shinR", -1], ["armL", "foreL", 0], ["armR", "foreR", 1]];
const LIVELY = { leg: 430 * DEG, arm: 480 * DEG };
function walker(): (m: WalkMoment) => Figure {
  let still = 1, yaw: number | null = null, turning = 0, axis: number | null = null, held = 0, steps = 0, hipY: number | null = null, goal = NOWHERE, away = NOWHERE, drift = NOWHERE, tuck = 0, lean = 0, stride = 0.45, par = 0, turnK = 0, at: [number, number] | null = null, vx = 0, vz = 0, was: Pose["turns"] | null = null;
  const floorFeet: FloorFoot[] = [], hold: Grip[] = [0, 1].map(() => ({ n: NaN, at: null, to: null, w: 0 })), swings = [0, 0], wrist: V3[] = [[0, 0, 0], [0, 0, 0]], twist: V3 = [0, 0, 0];
  /** Sideways (0 to 1) down an aisle too narrow for the arms, facing right (1) or left (-1), going forward (1) or aft; and the head turned to see where. */
  let crab = 0, crabs = false, sideOn = 1, along1 = 1, look = 0, room1 = 1;
  return (m) => {
    const k = m.scale, q = (r: number) => 1 - Math.exp(-m.dt * r);
    // (Sliding along a door post comes in little jerks: the body goes by the way it moves on the whole.)
    vx += (m.v.x - vx) * q(18);
    vz += (m.v.z - vz) * q(18);
    if (!at || Math.hypot(m.at[0] - at[0], m.at[2] - at[1]) > 0.3) at = [m.at[0], m.at[2]];
    at = [mix(at[0] + vx * m.dt, m.at[0], q(9)), mix(at[1] + vz * m.dt, m.at[2], q(9))];
    m.at = [at[0], m.at[1], at[1]];
    const v = { x: vx, z: vz }, speed = Math.hypot(vx, vz);
    const stair = m.cabin.stairs && m.onSteps ? landings(m.cabin) : null;
    still += ((speed < 0.12 ? 1 : 0) - still) * q(speed < 0.12 ? 7 : 16);
    // The body follows the way through where it is tight (you can still look anywhere). Which way
    // through changes only when you really go that way: by a doorway the places for "along" and
    // "across" lie a hand's width apart, and the body swung to and fro between them (25 Dec 2026).
    const across = stair || m.narrow === 2, narrow1 = m.narrow === 1 || (!m.narrow && m.duck > 0.25);
    const course = Math.atan2(-v.x, v.z) / DEG, moving = speed > 0.15;
    let want = m.heading;
    if (across || narrow1) {
      const line = stair ? 90 : moving && !(m.narrow === 1) ? (Math.abs(Math.sin(course * DEG)) > 0.72 ? 90 : Math.abs(Math.sin(course * DEG)) < 0.6 ? 0 : axis) : axis ?? (across ? 90 : 0);
      const next = m.narrow === 1 && !stair ? 0 : (line ?? (across ? 90 : 0));
      held = axis === null || next === axis ? 0 : held + m.dt;
      if (axis === null || stair || held > 0.12) { axis = next; held = 0; }
      const now = yaw ?? m.heading;
      const face = moving && Math.abs(turnBy(m.heading, course)) < 100 ? course : Math.abs(turnBy(now, m.heading)) > 110 ? m.heading : now;
      // (Which end of it: the one faced now, unless it is clearly the other.)
      const off = Math.abs(turnBy(face, axis)), nowOff = Math.abs(turnBy(now, axis));
      want = off < 80 || (off < 100 && nowOff <= 90) ? axis : axis + 180;
      // An aisle with too little room for the arms: sideways through it, as people do. (Until 26 Dec 2026 a hand
      // went from seat back to table to seat back: "looks very unnatural".)
      if (narrow1 && !across && axis === 0 && m.cabin.room) {
        if (Math.abs(v.z) > 0.15) along1 = Math.sign(v.z);
        let gap = 9;
        for (let d = -0.55; d <= 0.76; d += 0.1) gap = Math.min(gap, gapAt(m.cabin.room, m.at[0], m.at[1], m.at[2] + d * along1));
        room1 += (Math.min(gap, 1.2) - room1) * q(5);
        const was1 = crabs;
        crabs = gap < (crabs ? 0.62 : 0.56) * k;
        if (crabs && !was1) sideOn = Math.sin(now * DEG) < -0.25 ? -1 : 1;
        if (crabs) want = sideOn * (90 - 16 * along1);
      } else { crabs = false; room1 += (1.2 - room1) * q(5); }
    } else { axis = null; crabs = false; room1 += (1.2 - room1) * q(5); }
    crab += ((crabs ? 1 : 0) - crab) * q(6);
    if (yaw === null) { yaw = want; steps = stair ? 1 : 0; }
    // (Turning starts and ends gently, at a person's pace.)
    const dy = turnBy(yaw, want), pace = clamp(dy * 7, -260, 260);
    turning += (pace - turning) * q(16);
    yaw = (yaw + turning * m.dt + 360) % 360;
    steps += ((stair ? 1 : 0) - steps) * q(9);
    look += (-clamp(turnBy(yaw, along1 > 0 ? 0 : 180), -72, 72) * DEG * crab - look) * q(8);
    const f = ahead(yaw), l = leftOf(yaw), going = speed > 0.05 ? [v.x / speed, v.z / speed] : [f[0], f[2]];
    const fwd = going[0] * f[0] + going[1] * f[2], side = going[0] * l[0] + going[1] * l[2];
    const wantStride = (0.28 + 0.24 * clamp(speed / 1.1, 0, 1.4)) * k * mix(1, 0.55, Math.abs(side));
    stride += (wantStride - stride) * q(6);
    const hopping = m.hop, clearHome = (i: number): V3 => clearFoot(m.cabin.room, home(i, 0), f, k);
    const wide = mix(0.09, 0.075, tuck) * k;
    const floorAt = (x: number, z: number) => { const y = m.floor(x, z); return y !== null && Math.abs(y - m.at[1]) < 0.4 ? Math.min(y, m.at[1] + 0.1) : m.at[1]; };
    // (Between narrow handrails: feet closer together, and keep to the middle.)
    const rz = m.cabin.stairs?.rail?.z, gap = rz && !m.cabin.stairs?.rail?.one ? rz[1] - rz[0] : 1, together = clamp((gap - 0.38) / 0.16, 0.1, 1);
    if (rz && steps > 0.01) m.at = [m.at[0], m.at[1], mix(m.at[2], (m.cabin.stairs!.z[0] + m.cabin.stairs!.z[1]) / 2, ease(steps))];
    const upward = clamp(-f[0], -1, 1) / 2 + 0.5; // 1: facing up the steps, 0: down
    /** A foot on the steps. (It is put on its tread well before the body is over it, going up, and
     *  stays on it well after, going down. Counted from the foot of the steps either way.) */
    const tread = (i: number, S: number, q2: Stair[], odd: number) => {
      const on = mix(0.72, 0.85, upward), off = mix(0.38, 0.26, upward), ph = footPhase(S, (i + odd) % 2, on, off), sg = i === 0 ? 1 : -1;
      const place = (n: number): V3 => {
        const e = q2[clamp(n, 0, q2.length - 1)], down = f[0] > 0 ? 0.085 : 0;
        const p: V3 = [e.x - f[0] * (f[0] < 0 ? 0.105 * k + 0.12 * Math.max(0, 1 - k) : 0.065 * k) + down * Math.abs(f[0]) + l[0] * wide * sg * 0.6, e.y, m.at[2] + l[2] * wide * sg * together];
        return p[0] < m.cabin.stairs!.sill[0] + 0.15 ? clearFoot(m.cabin.room, p, f, k, false) : p;
      };
      const t0 = clamp(ph.t, 0, 1);
      return climbStep(place(ph.from), place(ph.to), mix(t0, Math.round(t0), still), ph.t === 0, clamp((S - ph.from) / off, 0, 1) * upward);
    };
    /** Where a foot would stand, `on` ahead of the body the way it is going. */
    const home = (i: number, on: number): V3 => {
      const sg = i === 0 ? 1 : -1, lat = side * on, far = clamp(sg * wide * (1 + 0.35 * Math.abs(side) * (1 - still)) + lat * 0.62, sg > 0 ? wide * 0.55 : -9, sg > 0 ? 9 : -wide * 0.55);
      const x = m.at[0] + f[0] * fwd * on + l[0] * far - f[0] * 0.05 * k, z = m.at[2] + f[2] * fwd * on + l[2] * far - f[2] * 0.05 * k;
      return [x, floorAt(x, z), z];
    };
    // Feet on the floor: one stays exactly where it was put down until the body has moved on from it
    // (or turned over it), then it steps. While they were worked out afresh every moment, a foot
    // between two free spots beside a seat or a door post jumped from one to the other: the shaking
    // by the doorway (owner, 25 Dec 2026).
    if (!floorFeet.length) for (const i of [0, 1]) { const p = clearFoot(m.cabin.room, home(i, 0), f, k); floorFeet.push({ at: p, from: p, to: p, t: 1, dur: 0.3 }); }
    const swinging = floorFeet.some((g) => g.t < 1);
    if (!swinging && hopping < 0.01) {
      // Which one is most in need of a step.
      const need = floorFeet.map((g, i) => {
        const h = clearHome(i), dx = g.at[0] - h[0], dz = g.at[2] - h[2], behind = -(dx * going[0] + dz * going[1]), off = Math.hypot(dx, dz);
        return speed > 0.12 ? Math.max(behind / (stride * 0.42), off / (stride * 0.95)) : off / (0.075 * k);
      });
      const i = need[0] >= need[1] ? 0 : 1;
      if (need[i] > 1) { const g = floorFeet[i]; g.from = g.to = g.at; g.t = 0; g.dur = clamp((stride / Math.max(speed, 0.05)) * 0.72, 0.2, 0.36); }
    }
    const lay = (i: number) => {
      const g = floorFeet[i];
      if (g.t < 1) {
        g.t = Math.min(1, g.t + m.dt / g.dur);
        const left = (1 - g.t) * g.dur, aim = clearFoot(m.cabin.room, home(i, speed * left + stride * 0.46 * clamp(speed / 0.3, 0, 1)), f, k);
        // (Where it goes is settled on the way there, not at the last moment.)
        g.to = g.t < 0.08 ? aim : mix3(g.to, aim, q(14) * clamp((1 - g.t) * 2.5, 0, 1));
        if (g.t >= 1) g.at = g.to;
      }
      const t = g.t, e = ease(t), far = clamp(Math.hypot(g.to[0] - g.from[0], g.to[2] - g.from[2]) / (0.35 * k), 0, 1), p0 = t < 1 ? mix3(g.from, g.to, e) : g.at;
      const lift = 0.055 * Math.sin(Math.PI * t) * (0.6 + 0.4 * k) * (0.4 + 0.6 * far);
      // Heel up as the foot leaves, toe up as it lands.
      const toe = t < 1 ? (Math.sin(Math.PI * clamp(t * 1.6, 0, 1)) * 0.45 * (fwd >= 0 ? 1 : 0.3) - Math.sin(Math.PI * clamp(t * 1.6 - 0.6, 0, 1)) * 0.22 * Math.max(0, fwd)) * far : 0;
      // (Pointing the toes needs the ankle higher, or they would go into the floor.)
      const p: V3 = [p0[0], p0[1] + Math.max(lift, TOE * Math.sin(Math.max(0, toe)) * k) + ANKLE * k, p0[2]];
      // (On a slope, like the Chinook's ramp, the sole lies along it.)
      const tilt = floorAt(p[0] + f[0] * 0.14, p[2] + f[2] * 0.14) - floorAt(p[0], p[2]);
      return { p, toe: toe - (Math.abs(tilt) < 0.045 ? Math.atan2(tilt, 0.14) : 0), planted: t >= 1 || t < 0.02, t };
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
    let L = lay(0), R = lay(1);
    if (steps > 0.01 && m.cabin.stairs) {
      const q2 = landings(m.cabin), n = along(q2, m.at[0]), w = ease(steps);
      // Onto the steps with whichever foot is nearer its place on them.
      if (stair && steps < 0.25) { const miss = [0, 1].map((o) => [L, R].reduce((sum, g, i) => { const p = tread(i, n, q2, o).p; return sum + Math.hypot(p[0] - g.p[0], p[2] - g.p[2]); }, 0)); if (miss[1 - par] < miss[par] - 0.05) par = 1 - par; }
      const a = tread(0, n, q2, par), b = tread(1, n, q2, par);
      // (Off them, the feet go on from where they stand.)
      if (stair && steps > 0.6) [a, b].forEach((g, i) => { const p: V3 = [g.p[0], floorAt(g.p[0], g.p[2]), g.p[2]]; floorFeet[i] = { at: p, from: p, to: p, t: 1, dur: 0.3 }; });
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
    turnK += ((stair ? 0 : Math.max(narrow1 ? Math.abs(Math.sin(yaw * DEG)) : 0, clamp(Math.abs(dy) / 40, 0, 1))) - turnK) * q(7);
    const turned = turnK, knees = Math.min(m.duck * mix(0.45, 0.55, turned), mix(0.28, 0.3, turned));
    const sink = knees + 0.17 * m.give, up = !!stair && f[0] < 0, bend = leanTo((m.duck - knees) / k);
    const wantLean = bend + 0.12 * m.give + (stair && speed > 0.1 ? (up ? 0.2 : 0.05) : 0.03 * clamp(speed, 0, 1.5));
    lean += (wantLean - lean) * (hipY === null ? 1 : q(14));
    // The hips: as high as both planted legs allow.
    let y = m.at[1] + (HIP_Y - 0.02) * k - sink * (sink > 0 ? 1 : 0) - steps * mix(0.085 * (stair ? clamp(along(stair, m.at[0]) - 0.4, 0, 1) : 1), 0.03, upward) * (1 - still * 0.7) * k;
    for (const g of [L, R]) {
      const dx = g.p[0] - m.at[0], dz = g.p[2] - m.at[2], out = Math.max(0, Math.hypot(dx, dz) - 0.1045 * k);
      if (g.planted) y = Math.min(y, g.p[1] + Math.sqrt(Math.max(0.05, (LEG * k) ** 2 - out * out)) + LEG_Y * k + 0.02 * k);
    }
    hipY = hipY === null ? y - m.at[1] : hipY + (y - m.at[1] - hipY) * q(12);
    const hop = m.hop;
    if (hop > 0) for (const g of [L, R]) { g.p[1] += hop; g.toe += 0.5 * clamp(hop * 8, 0, 1); }
    const narrow = stair ? 0.35 : m.narrow === 2 ? 1 : Math.max(crab, m.duck > 0.25 ? 0.6 : 0, clamp((0.8 * k - room1) / (0.24 * k), 0, 1));
    tuck += (narrow - tuck) * q(8);
    const back: V3 = [m.at[0] - f[0] * lean * 0.16 * k, m.at[1] + hipY + hop, m.at[2] - f[2] * lean * 0.16 * k];
    // Hands: on the handrails of the steps, each moving on up (or down) the rail as the opposite foot steps, held just
    // ahead of the body and let go beside the hip. (Until 26 Dec 2026 they went by themselves, in short quick hops, the
    // elbows out behind: "terrible… Unnatural bending". Real people's hands go with the opposite foot.)
    const rl = stair || steps > 0.02 ? m.cabin.stairs?.rail : undefined, hands: Body["hands"] = [null, null], armLen = (UPPER + FORE_LEN) * k;
    for (const i of [0, 1]) {
      const g = hold[i], sg = i === 0 ? 1 : -1, S = shoulderOf(back, yaw, k, lean + away.lean, i), away3 = (p: V3, o = S) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) / armLen;
      const outer = l[2] * sg > 0, use = !!rl && !(rl.one && outer) && Math.abs(f[0]) > 0.7;
      let p: V3 | null = g.at, way: V3 | undefined;
      if (rl && m.cabin.stairs) {
        const a = Math.atan2(rl.from[1] - rl.to[1], rl.to[0] - rl.from[0]), ca = Math.cos(a), sa = Math.sin(a), len = Math.hypot(rl.to[0] - rl.from[0], rl.to[1] - rl.from[1]);
        const dir = f[0] < 0 ? -1 : 1; // (-1: up; u runs down the rail from its upper end)
        way = [ca * dir, -sa * dir, 0];
        if (use && stair) {
          const n = along(stair, m.at[0]), pos = (c: number): [number, number] => { const c2 = clamp(c, 0, stair.length - 1), b = Math.min(stair.length - 2, Math.floor(c2)), t = c2 - b; return [mix(stair[b].x, stair[b + 1].x, t), mix(stair[b].y, stair[b + 1].y, t)]; };
          const here = pos(n), shoulder = (c: number): V3 => { const o = pos(c); return [S[0] + o[0] - here[0], S[1] + o[1] - here[1], S[2]]; };
          const z = outer ? rl.z[1] : rl.z[0], spot = (u: number): V3 => [rl.from[0] + clamp(u, 0.04, len - 0.04) * ca, rl.from[1] - clamp(u, 0.04, len - 0.04) * sa, z];
          /** Where hold number c is: as far ahead as is comfortable, and still in reach when the body has gone past it. */
          const holdAt = (c: number): V3 => {
            const A = shoulder(c - 0.8), B = shoulder(c + 0.4), u = (o: V3) => (o[0] - rl.from[0]) * ca - (o[1] - rl.from[1]) * sa;
            let best = spot(u(A)), least = 9;
            for (let on = 0.4; on > -0.4; on -= 0.04) { const q3 = spot(u(A) - on * k), far = Math.max(away3(q3, A), away3(q3, B)); if (far < 0.93) return q3; if (far < least) { least = far; best = q3; } }
            return best;
          };
          const lo = 0.8, odd = (1 - i + par) % 2, J = Math.floor((n + lo - odd) / 2) * 2 + odd, d = n - J, moving1 = d > 1.2, t0 = moving1 ? (d - 1.2) / 0.8 : 0, t = mix(t0, Math.round(t0), still);
          if (dir > 0) {
            // Down, the rail ahead falls away out of reach: the hand slides loosely along it beside the hip, a little to and fro with the steps.
            const beside = (S[0] - rl.from[0]) * ca - (S[1] - rl.from[1]) * sa, sway = Math.sin((n - odd) * Math.PI) * 0.06 * (1 - still);
            let on = 0.12;
            while (on > -0.12 && away3(spot(beside + (on + 0.06) * k)) > 0.95) on -= 0.02;
            const aim = spot(beside + (on + sway) * k);
            g.at = g.at && g.w > 0.05 && Math.hypot(g.at[0] - aim[0], g.at[1] - aim[1]) < 0.4 ? mix3(g.at, aim, q(16)) : aim;
            g.n = NaN;
            p = g.at;
          } else if (!moving1 || t < 0.02 || t > 0.98) {
            const c = moving1 && t > 0.5 ? J + 2 : J;
            if (g.n !== c || !g.at) { g.at = g.to ?? holdAt(c); g.n = c; }
            g.to = null;
            p = g.at;
          } else {
            const from = J, t2 = t, aim = holdAt(J + 2);
            if (g.n !== from || !g.at) { g.at = g.at && g.w > 0.05 ? g.at : holdAt(from); g.n = from; }
            // (Where it goes is settled on the way.)
            g.to = g.to ? mix3(g.to, aim, q(12) * clamp((1 - t2) * 2, 0, 1)) : aim;
            const e = ease(t2), up = Math.sin(Math.PI * t2) * 0.045;
            p = mix3(g.at, g.to, e);
            p = [p[0], p[1] + up, p[2] - Math.sign(l[2] * sg) * up * 0.3];
          }
        }
      }
      // (Ducking low under the door frame the shoulder comes right down to the rail: let go of it, not fold the arm up double.)
      const keep = !!p && !!rl && use && hop < 0.02 && away3(p) < 1.02 && away3(p) > (g.w > 0.5 ? 0.42 : 0.52) && (p[0] - S[0]) * f[0] > (stair ? -0.2 : -0.1) * k;
      g.w = clamp(g.w + (keep ? m.dt / 0.4 : -m.dt / 0.3), 0, 1);
      if (!keep && g.w <= 0) Object.assign(g, { n: NaN, at: null, to: null });
      if (p && g.w > 0 && way) hands[i] = { at: p, w: ease(g.w), rail: way };
    }
    // Arms swing against the legs.
    const reachF = (g: V3) => ((g[0] - m.at[0]) * f[0] + (g[2] - m.at[2]) * f[2] + 0.05 * k) / k, sw = mix(0.75, 0.4, steps);
    [L, R].forEach((g, i) => (swings[i] += (clamp(reachF(g.p), -0.45, 0.45) * sw - swings[i]) * q(11)));
    const body: Body = { hip: back, yaw, scale: k, lean, headPitch: m.headPitch, feet: [L.p, R.p], toes: [L.toe, R.toe], hands, swing: [swings[0], swings[1]], tuck, look };
    // Round what the head would meet (the ceiling's curve, a door frame, a headrest).
    if (m.cabin.room) {
      const soon: Body = { ...body, yaw: yaw + turning * 0.11, hip: [back[0] + vx * 0.11, back[1], back[2] + vz * 0.11] };
      const to = (goal = clearHead(m.cabin.room, headOf(soon, m.hat), away, k, undefined, goal)), w = q(14), n = q(16); // (where it is about to be: moving aside takes a moment)
      // (Twice smoothed: two ways round a door frame are often equally good, and it must not dart between them.)
      drift = { lean: mix(drift.lean, to.lean, w), roll: mix(drift.roll, to.roll, w), sink: mix(drift.sink, to.sink, w) };
      away = { lean: mix(away.lean, drift.lean, n), roll: mix(away.roll, drift.roll, n), sink: mix(away.sink, drift.sink, n) };
    }
    const g = figure(aside(body, away)), t = g.pose.turns;
    // Whatever happens (a turn on the spot, a pushed stick let go), no joint turns faster than a person's.
    // (All of a limb by the same part of its way: each joint for itself, the hand or foot wobbled on its way there.)
    if (was) for (const [up, low, i] of LIMBS) {
      const a = was[up]!, b = t[up]!, c = was[low]!, d = t[low]!, sa: V3 = [a[0], a[1], i < 0 ? 0 : twist[i]], sb: V3 = [b[0], b[1], i < 0 ? 0 : g.pose.twist![i]];
      const most = i < 0 ? LIVELY.leg : LIVELY.arm, way = Math.max(...(i < 0 ? [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])] : [shoulderApart(sa, sb) * 0.8]), Math.abs(d[0] - c[0]) * 0.7, Math.abs(d[1] - c[1]) * 0.7);
      let part: number = way > most * m.dt ? (most * m.dt) / way : 1;
      if (i >= 0) part = Math.min(part, q(30));
      if (i < 0) t[up] = [mix(a[0], b[0], part), mix(a[1], b[1], part)];
      else { const m = shoulderBetween(sa, sb, part); t[up] = [m[0], m[1]]; twist[i] = m[2]; }
      t[low] = [mix(c[0], d[0], part), mix(c[1], d[1], part)];
      if (i >= 0) wrist[i] = mix3(wrist[i], g.pose.hands?.[i as 0 | 1] ?? [0, 0, 0], part);
    }
    g.pose.hands = [wrist[0], wrist[1]];
    g.pose.twist = [twist[0], twist[1], look];
    g.pace = mix(1, 0.55, crab);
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
  /** How far each toe points down (radians; a foot pushing off, or in the air). */
  toeL?: number;
  toeR?: number;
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

/** `flow`: hands and feet go through the keys without stopping at each (and are only lifted where a key says so). */
function play(keys: Key[], dur: number, m: SeatMove, roof?: (hip: V3) => number, flow = false): Script {
  const fit = seatFit(m.seat, m.scale, m.hat), sat = seatPose(m.seat, m.scale, m.pilot, 0, m.hat);
  const ys = keys.map((k) => k.yaw); for (let i = 1; i < ys.length; i++) ys[i] = ys[i - 1] + turnBy(ys[i - 1], ys[i]);
  // Smooth through the keys (slopes that never overshoot).
  const curve = (v: number[], i: number, u: number) => {
    const d = (n: number) => (v[n + 1] - v[n]) / Math.max(1e-6, keys[n + 1].t - keys[n].t);
    const slope = (n: number) => { if (n <= 0 || n >= keys.length - 1) return 0; const a = d(n - 1), b = d(n); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
    const h = keys[i + 1].t - keys[i].t, a = slope(i) * h, b = slope(i + 1) * h, u2 = u * u, u3 = u2 * u;
    return v[i] * (2 * u3 - 3 * u2 + 1) + a * (u3 - 2 * u2 + u) + v[i + 1] * (3 * u2 - 2 * u3) + b * (u3 - u2);
  };
  // (Beside the Blackbird's handrails the hands are close in: the arms bend at the elbow as they do on the jets' stairs.)
  const loose = flow || !!m.cabin.door?.ladder?.bar;
  const eyeOf = (g: Figure): V3 => g.eye;
  const body = (u: number): { b: Body; sit: number } => {
      const T = clamp(u, 0, 1); let i = 0;
      while (i < keys.length - 2 && T > keys[i + 1].t) i++;
      const a = keys[i], b = keys[i + 1], x = clamp((T - a.t) / Math.max(1e-6, b.t - a.t), 0, 1), e = ease(x);
      const step = (p: V3, q: V3, lift = b.lift ?? 0.09): V3 => { const far = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        const o = mix3(p, q, e); if (b.edge && Math.abs(q[1] - p[1]) > 0.03) o[1] = mix(p[1], q[1], ease(q[1] > p[1] ? x * 2 : x * 2 - 1)); o[1] += Math.sin(Math.PI * x) * lift * clamp((far - 0.04) / 0.12, 0, 1); return o; };
      const through = (which: "l" | "r", lift = 0): V3 => { const o = [0, 1, 2].map((n) => curve(keys.map((q) => q[which][n]), i, x)) as V3; o[1] += Math.sin(Math.PI * x) ** 1.5 * lift; return o; };
      const hold = (p?: V3, q?: V3): Hold | null => (p && q ? { at: mix3(p, q, e), w: 1, free: loose, sure: sit } : p ? { at: p, w: 1 - e, free: loose, sure: sit } : q ? { at: q, w: e, free: loose, sure: sit } : null);
      const sit = curve(keys.map((k) => k.sit ?? 0), i, x), hip: V3 = [0, 1, 2].map((n) => curve(keys.map((k) => k.hip[n]), i, x)) as V3;
      // (Bent far enough for the roof at every moment, not only at the keys.)
      let lean = curve(keys.map((k) => k.lean), i, x);
      if (roof && sit < 0.8) hip[1] = Math.min(hip[1], Math.max(roof(hip) + (lean2drop(1.05) - headTop(m.hat) + HIP_Y) * m.scale, (m.seat.hip as V3)[1] + 0.02));
      if (roof) lean = mix(under(hip[1], roof(hip), m, lean), lean, ease(sit * 16 - 15));
      return { b: { hip, yaw: curve(ys, i, x), scale: m.scale * mix(1, fit, clamp(sit * 2, 0, 1)), lean, feet: flow ? [through("l", a.l === b.l ? 0 : b.lift), through("r", a.r === b.r ? 0 : b.lift)] : [step(a.l, b.l), step(a.r, b.r, b.liftR ?? b.lift)], toes: flow ? [curve(keys.map((q) => q.toeL ?? 0), i, x), curve(keys.map((q) => q.toeR ?? 0), i, x)] : undefined, hands: [hold(a.hl, b.hl), hold(a.hr, b.hr)] }, sit };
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
/** Hands resting on the thighs. Bent well forward they hang under the shoulders instead (that
 *  close to the shoulders, the elbows went up behind the back). */
function lap(hip: V3, yaw: number, k: number, lean = 0): { hl: V3; hr: V3 } {
  const q = clamp((lean - 0.2) / 0.25, 0, 1), up = mix(0.1, 0.45 * Math.cos(lean) - 0.42, q), fwd = mix(0.2, 0.45 * Math.sin(lean) + 0.08, q), out = mix(0.12, 0.17, q);
  const f = ahead(yaw), l = leftOf(yaw), h = (s: number): V3 => [hip[0] + (f[0] * fwd + l[0] * out * s) * k, hip[1] + up * k, hip[2] + (f[2] * fwd + l[2] * out * s) * k];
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
  // (In the palm, as sitPose has it.)
  const held = (i: 0 | 1): V3 | undefined => { const p = m.pilot?.hands[i], d = PALM * k * (i ? -1 : 1); return p && [p[0] + l[0] * d, p[1], p[2] + l[2] * d]; };
  return { t, hip: s.hip as V3, yaw: s.facing, lean: -s.rec, l: foot(0), r: foot(1), hl: held(0), hr: held(1), sit: 1 };
}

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
    const off = Math.max(0.02, Math.abs(from[0]));
    const n = stay(0.09 * sd), o = stay(-0.09 * sd), back0 = stand(0, [sd * off * 0.4, from[1], from[2] - TURN_BACK - Math.min(low, 0.5) * 0.3], 0, k), n0 = sd > 0 ? back0.r : back0.l;
    // (Turn to the front first, low, a step back from the headrests.)
    if (Math.abs(turnBy(m.yaw, 0)) > 20) out.push({ ...back0, t: 0.1, hip: [back0.hip[0], back0.hip[1] - Math.min(low, 0.5), back0.hip[2]], lean: leanTo(Math.max(0, low - 0.5) / k) });
    const up = Math.min(start.hip[1], floor + (HIP_Y - 0.05) * k), zs = Math.max(n[2], o[2]), at3 = (x: number, y: number, z: number): V3 => [x, y, z];
    // Each foot goes down on the floor in front of the seat, then slides under the panel to its pedal.
    const slot = (e: V3): V3 => [e[0], Math.min(e[1], y), Math.min(e[2], hip[2] + SLOT * k)], a1 = slot(endNear), a2 = slot(endFar);
    const h1 = at3(sd * off * 0.4, up, (from[2] + zs) / 2), h2 = at3(sd * off * 0.8, up - 0.03 * k, zs + 0.03);
    // Where the hips go (sideways from the seat's middle as a part of the way to it, up, forward) and how far the body
    // turns away from the seat, found by trying thousands of ways and measuring them: the console's back edge is
    // only 20 cm in front of the hips and the wheel's rim just over the knees, and with a foot still on the floor between
    // the seats the bent knee went through one or the other (up to 16 cm; 25 Dec 2026).
    // Sideways, the way people get in: turned to put the hip nearest the seat first through the gap
    // beside the pedestal, down onto the cushion still turned, then round to the front as the
    // second leg comes over. (Numbers found by trying thousands against every cockpit.)
    const over1 = (p: V3, q: V3): V3 => [mix(p[0], q[0], 0.35), floor + 0.537 * k, hip[2] + 0.237 * k];
    const H = (side: number, up: number, fwd: number): V3 => at3(hip[0] - sd * gap * side, hip[1] + up * k, hip[2] + fwd);
    const H3 = H(0.4, 0.363, -0.25), H4 = H(0.135, 0.164, 0.016), H5 = H(0.135, 0.163, -0.032), H6 = H(0, 0.028, 0);
    const wait: V3 = [mix(o[0], hip[0], 0.008), o[1] + 0.342 * k, o[2] + 0.27 * k], Y3 = sd * 50, Y4 = sd * 55, Y5 = sd * 55;
    out.push({ t: 0.22, hip: h1, yaw: sd * 20, lean: under(h1[1], roof, m, 0.1), ...both(n, n0), lift: 0.06 });
    out.push({ t: 0.33, hip: h2, yaw: sd * 10, lean: under(h2[1], roof, m, 0.12), ...both(n, o), lift: 0.06 });
    const l3 = under(H3[1], roof, m, 0.42); out.push({ t: 0.48, hip: H3, yaw: Y3, lean: l3, ...both(n, o), ...lap(H3, Y3, k, l3), sit: 0.1 });
    out.push({ t: 0.58, hip: H4, yaw: Y4, lean: under(H4[1], roof, m, 0.12), ...both(over1(n, a1), o), ...lap(H4, Y4, k, under(H4[1], roof, m, 0.12)), sit: 0.3, lift: 0.02 });
    out.push({ t: 0.68, hip: H5, yaw: Y5, lean: under(H5[1], roof, m, 0.12), ...both(a1, wait), ...lap(H5, Y5, k, under(H5[1], roof, m, 0.12)), sit: 0.4, lift: 0.02 });
    out.push({ t: 0.79, hip: H6, yaw: 0, lean: under(H6[1], roof, m, -0.3), ...both(mix3(a1, endNear, 0.5), over1(o, a2)), ...lap(H6, 0, k, under(H6[1], roof, m, -0.3)), sit: 0.5, lift: 0.02 });
    out.push({ t: 0.89, hip: H6, yaw: 0, lean: under(H6[1], roof, m, 0), ...both(endNear, a2), ...lap(H6, 0, k, under(H6[1], roof, m, 0)), sit: 0.55, lift: 0.02 });
    return play([...out, end], 3.2, m, over);
  }
  const front = (from[0] - hip[0]) * f[0] + (from[2] - hip[2]) * f[2];
  if (front > 0.25) {
    // In front of it (the Chinook's side seats): turn your back to it, and down.
    const feet = { l: at(0.11 * k, 0.47 * k, y), r: at(-0.11 * k, 0.47 * k, y) }, up = at(0, 0.45 * k, 0), mid = at(0, 0.2 * k, hip[1] + 0.2 * k);
    out.push({ ...stand(0.4, [up[0], floor, up[2]], s.facing, k, bent, sink), ...feet });
    out.push({ t: 0.72, hip: mid, yaw: s.facing, lean: under(mid[1], roof, m, 0.6), ...feet, ...lap(mid, s.facing, k, under(mid[1], roof, m, 0.6)), sit: 0.2 });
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
  out.push({ t: 0.64, hip: h2, yaw: s.facing, lean: under(h2[1], roof, m, 0.34), ...both(foot(near * 0.45, 0.42 * k), foot(near + 0.1, 0.24 * k)), ...lap(h2, s.facing, k, under(h2[1], roof, m, 0.34)), sit: 0.2, lift: 0.05, edge: true });
  out.push({ t: 0.83, hip: h3, yaw: s.facing, lean: under(h3[1], roof, m, 0.14), ...both(endNear, foot(near * 0.62, 0.46 * k)), ...lap(h3, s.facing, k, under(h3[1], roof, m, 0.14)), sit: 0.55, lift: 0.03, edge: true });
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
    const R = ladder.rungs as V3[], n = R.length, bar = ladder.bar, bend = bar ? bar.bend : n, z = ladder.z, rail = ladder.rail as V3, w = 0.11, out = 0.34 * k;
    const foot = (i: number, sd: number): V3 => (i < 0 ? [R[0][0] + 0.3, A, z + sd * w] : [R[i][0] + 0.07 * k, R[i][1] + A, z + sd * w]);
    // (Facing the playne from its left, your left hand is toward the nose.)
    const hold = (y: number, sd: number, x = 9): V3 => { if (bar && y > R[bend][1] - 0.4) return [bar.from[0] + 0.02, Math.min(y + 0.1, bar.from[1]), z + sd * bar.dz]; for (const r of R) if (r[1] >= y - 0.12) return [r[0] + 0.02, r[1] + 0.02, z + sd * 0.15]; if (x - rail[0] > 0.62 * k) return [R[n - 1][0] - 0.02, R[n - 1][1] + 0.05, z + sd * 0.19]; return [rail[0], rail[1] + 0.02, z + sd * 0.17]; };
    const base = stand(0.1, [R[0][0] + 0.36 * k, 0, z], 90, k, 0.05);
    base.hl = hold(1.25 * k, 1); base.hr = hold(1.05 * k, -1);
    keys.push(base);
    const last = n - 1, T0 = 0.1, T1 = 0.6, low = bar ? 0.18 : 0;
    // (The left foot ends on the top rung, so the right one, on the inside once you turn to the
    // front, goes over the edge first and the legs never cross.)
    for (let i = 0; i <= last; i++) {
      const left = (last - i) % 2 === 0, l = foot(left ? i : i - 1, 1), r = foot(left ? i - 1 : i, -1), t = T0 + ((T1 - T0) * (i + 1)) / (last + 1);
      const yb = R[i][1], hy = yb - (i ? 0.1 : 0.16) + (HIP_Y - 0.1) * k, x = R[i][0] + out;
      const grip = (sd: number, y: number) => hold(y, sd, x);
      if (bar && i > bend) {
        // (Over the wide edge of the body you walk up treads, upright, a hand on the rail either side.)
        const hx = R[i][0] + 0.16, on = (sd: number, a: number): V3 => { const q = clamp(hx - 0.16 - a, bar.to[0], bar.from[0]), f = (q - bar.from[0]) / (bar.to[0] - bar.from[0]); return [q, mix(bar.from[1], bar.to[1], f), z + sd * bar.dz]; };
        keys.push({ t, hip: [hx, R[i - 1][1] + (HIP_Y - 0.03) * k, z], yaw: 90, lean: 0.14, l, r, hl: on(1, left ? 0 : 0.16), hr: on(-1, left ? 0.16 : 0), lift: i === bend + 1 ? 0.26 : 0.13 });
        continue;
      }
      keys.push({ t, hip: [x, hy, z], yaw: 90, lean: 0.14, l, r, hl: grip(1, hy + ((left ? 0.3 : 0.5) - low) * k), hr: grip(-1, hy + ((left ? 0.5 : 0.3) - low) * k), lift: bar && i === bend ? 0.16 : 0.05 });
    }
    const seat = m.seat.hip as V3, pan = seat[1] - 0.06, S = (sd: number, dz: number): V3 => [sd * 0.15, pan + A, seat[2] + dz], S2: V3 = [-0.1, pan + A, seat[2] + 0.28];
    const rl = (dz: number): V3 => [rail[0], rail[1] + 0.02, z + dz], rr = (dz: number): V3 => [-rail[0], rail[1] + 0.02, z + dz];
    const tall = pan + (HIP_Y - 0.12) * k, over = rail[1] + 0.12 + A, high = R[last][1] + (HIP_Y - 0.12) * k, stay = foot(last, 1);
    const near = R[last][0];
    if (rail[1] - seat[1] > 0.42) {
      // A deep cockpit (the Blackbird's): stand up tall to bring each leg over the edge, then down.
      const up = pan + (HIP_Y - 0.02) * k, lh = (dz: number): V3 => [rail[0], rail[1] + 0.02, z + Math.min(dz, 0.2)];
      keys.push({ t: 0.67, hip: [near + 0.08, high + 0.06, z], yaw: 86, lean: 0.3, l: stay, r: foot(last - 1, -1), hl: lh(0.24), hr: rl(-0.2) });
      keys.push({ t: 0.72, hip: [near - 0.06, high + 0.08, z - 0.02], yaw: 76, lean: 0.42, l: stay, r: [rail[0] + 0.05, over, z - 0.04], hl: lh(0.26), hr: rl(-0.22), lift: 0.16 });
      keys.push({ t: 0.78, hip: [0.5, Math.max(up, rail[1] + 0.52 * k), z], yaw: 60, lean: 0.5, l: stay, r: S2, hl: lh(0.26), hr: rr(0.2), lift: 0.12 });
      keys.push({ t: 0.84, hip: [0.2, Math.max(up, rail[1] + 0.44 * k), seat[2] + 0.18], yaw: 30, lean: 0.44, l: [rail[0] + 0.03, over + 0.02, z + 0.06], r: S2, hl: lh(0.26), hr: rr(0.2), lift: 0.22 });
      keys.push({ t: 0.89, hip: [0.05, up - 0.05, seat[2] + 0.12], yaw: 8, lean: 0.4, l: S(1, 0.3), r: S2, hl: lh(0.26), hr: rr(0.2), lift: 0.16 });
      keys.push({ t: 0.95, hip: [0, seat[1] + 0.32 * k, seat[2] - 0.02], yaw: 0, lean: 0.35, l: mix3(S(1, 0.3), end.l, 0.85), r: mix3(S(-1, 0.3), end.r, 0.85), hl: rl(0.1), hr: rr(0.1), sit: 0.3, lift: 0.02 });
      return play([...keys, end], 10.5, m, (h) => (h[0] < 0.5 ? rail[1] + 1.6 : 9));
    }
    keys.push({ t: 0.67, hip: [near + 0.06, high, z], yaw: 84, lean: 0.55, l: stay, r: foot(last - 1, -1), hl: rl(0.3), hr: rl(-0.2) });
    keys.push({ t: 0.72, hip: [near - 0.08, high, z - 0.02], yaw: 74, lean: 0.62, l: stay, r: [rail[0] + 0.03, over, z - 0.02], hl: rl(0.34), hr: rl(-0.22), lift: 0.16 });
    keys.push({ t: 0.775, hip: [0.5, Math.max(tall, rail[1] + 0.32 * k), z - 0.03], yaw: 56, lean: 0.66, l: stay, r: S2, hl: rl(0.36), hr: rr(0.3), lift: 0.03 });
    keys.push({ t: 0.835, hip: [0.2, tall + 0.03, seat[2] + 0.14], yaw: 26, lean: 0.46, l: [rail[0] + 0.02, over, z + 0.2], r: S2, hl: rl(0.42), hr: rr(0.34), lift: 0.04 });
    keys.push({ t: 0.885, hip: [0.05, tall - 0.04, seat[2] + 0.12], yaw: 8, lean: 0.4, l: S(1, 0.3), r: S2, hl: rl(0.3), hr: rr(0.3), lift: 0.03 });
    keys.push({ t: 0.945, hip: [0, seat[1] + 0.3 * k, seat[2] - 0.02], yaw: 0, lean: 0.35, l: mix3(S(1, 0.3), end.l, 0.85), r: mix3(S(-1, 0.3), end.r, 0.85), hl: rl(0.1), hr: rr(0.1), sit: 0.3, lift: 0.02 });
    return play([...keys, end], 7.6, m, (h) => (h[0] < 0.5 ? mix(3.5, 3.2, clamp((h[0] - 0.12) / 0.2, 0, 1)) : mix(3.2, 3.9, clamp((h[0] - 1.0) / 0.25, 0, 1))));
  }
  if (m.cabin.door.wing) return overWing(m, end);
  // The Cessna, the way pilots do it: walk up beside the seat, the near foot in over the sill, duck and push off
  // the other leg, bottom down on the seat, and the outside leg follows. (Out: the same the other way.)
  // (Until 25 Dec 2026 the feet slid to the door, he stood on one bent leg with the other in the air, then floated
  // up onto the seat with an elbow behind his back: "Limbs stretching and contorting".)
  const e = m.cabin.door.entry!, P = m.cabin.seats.find((s) => s.kind !== "pax" && s.hip[0] > 0)!.hip as V3, fl = e.floor + 0.015 + A, H = (HIP_Y - 0.02) * k;
  const g = e.foot as V3, IN = (m.cabin.seats.find((s) => s.kind === "pilot")!.headroom ?? 9) - 0.025, WING = IN + 0.045;
  const post = e.post as V3, frame: V3 = [post[0] + 0.01, post[1] - 0.24, post[2] - 0.02], rear = e.rear as V3, step: V3 = [e.step[0], e.step[1] + A, e.step[2]];
  const roof = (h: V3) => (h[0] > e.sill + 0.12 ? WING : IN), small = k < 0.9, seatY = P[1];
  const at = (t: number, hip: V3, yaw: number, lean: number, l: V3, r: V3, more: Partial<Key> = {}): Key => ({ t, hip, yaw, lean: under(hip[1], roof(hip), m, lean), l, r, ...more });
  if (m.seat.kind === "pax") {
    // The back seats: a foot in and leaning in; the squeeze past the front seat (which on
    // the real one slides out of the way) isn't shown: the next moment you are sitting.
    const way = walkUp(m, [g[0] + 0.06, 0, g[2] - 0.04], 40, WING), near = way[way.length - 1], hip: V3 = [g[0] + 0.02, H - 0.03, g[2] - 0.06], T = near.t;
    way.push(at(T + 0.35, [g[0] + 0.05, H, g[2] - 0.05], 44, 0.2, near.l, [e.sill + 0.16, fl + 0.05, P[2] - 0.06], { hr: [e.sill, e.floor + 0.72, P[2] + 0.3], toeR: 0.2 }));
    way.push(at(T + 0.75, hip, 48, 0.5, near.l, [e.sill - 0.08, fl, P[2] - 0.16], { hr: [e.sill, e.floor + 0.72, P[2] + 0.3], hl: rear }));
    const go = play(timed(way), T + 0.75, m, roof, true), there = play([{ ...end, t: 0 }, end], 1, m).at(1), all = go.dur / 0.86;
    return { dur: all, at: (u) => (u < go.dur / all ? go.at((u * all) / go.dur) : there) };
  }
  let t: number;
  const inR: V3 = small ? [e.sill - 0.13, fl, P[2] + 0.42] : [e.sill - 0.17, fl, P[2] + 0.47];
  if (small) {
    // A short pilot uses the step on the gear leg, from behind it, facing the way the playne does, as Cessna pilots tell
    // each other to: left foot on the step, right hand on the door's frame, up, the right leg in ahead of the seat, sit,
    // and the left leg follows. (Owner, 26 Dec 2026: "terribly executed. Legs bend unnaturally": he stood in front of
    // the step, which was at the height of his hips, and put a foot up behind his back.)
    const [bx, bz] = e.behind, up = step[1] - A + H, grip: V3 = [e.sill + 0.01, 1.27, rear[2]], ground = (z: number, toe = 0): V3 => [bx - 0.09, A + TOE * Math.sin(toe) * k, z + TOE * (1 - Math.cos(toe)) * k];
    const round: V3[] = m.from[2] > bz + 0.35 ? [[Math.max(m.from[0], 1.62), 0, Math.min(m.from[2], 0.25)], [1.6, 0, bz + 0.1], [bx + 0.3, 0, bz - 0.12]] : [];
    keys.splice(0, 1, ...walkUp(m, [bx, 0, bz], 4, WING, round));
    const w = keys[keys.length - 1], in1: V3 = [e.sill - 0.07, fl, P[2] + 0.37];
    t = w.t;
    keys.push(at((t += 0.45), [bx, H - 0.02, bz + 0.07], 4, 0.16, step, w.r, { lift: 0.12 }));
    keys.push(at((t += 0.35), [bx - 0.03, H + 0.06, bz + 0.27], 4, 0.34, step, ground(w.r[2], 0.75), { hr: grip, toeR: 0.75 }));
    keys.push(at((t += 0.4), [bx - 0.09, up - 0.07, step[2] + 0.02], 4, 0.2, step, [bx - 0.17, step[1] - 0.12, step[2] - 0.16], { hr: grip, toeR: 0.5 }));
    keys.push(at((t += 0.32), [bx - 0.16, up - 0.05, step[2] + 0.16], 3, 0.24, step, [e.sill + 0.13, fl + 0.07, P[2] - 0.02], { hr: grip, toeR: 0.2 }));
    keys.push(at((t += 0.32), [bx - 0.23, up - 0.07, P[2] - 0.12], 2, 0.34, step, in1, { hr: grip, toeL: 0.2 }));
    keys.push(at((t += 0.35), [e.sill + 0.05, seatY + 0.09, P[2]], 0, 0.42, [step[0] - 0.02, step[1] + 0.06, step[2] + 0.03], in1, { hr: mix3(grip, post, 0.6), hl: frame, sit: 0.05, toeL: 0.65 }));
  } else {
    keys.splice(0, 1, ...walkUp(m, [g[0] + 0.02, 0, g[2] - 0.04], 13, WING));
    const w = keys[keys.length - 1], x = w.hip[0], z = w.hip[2];
    t = w.t;
    keys.push(at((t += 0.4), [x + 0.03, H, z], 12, 0.02, w.l, [e.sill + 0.17, fl + 0.05, P[2] + 0.2], { hr: post, toeR: 0.25 }));
    keys.push(at((t += 0.33), [x - 0.02, H, z - 0.01], 11, 0.16, w.l, inR, { hr: post }));
    // Up on the toes of the back foot, and in.
    keys.push(at((t += 0.4), [e.sill + 0.13, Math.max(seatY + 0.03, H + 0.05), P[2] + 0.01], 9, 0.4, [w.l[0], A + TOE * Math.sin(0.6) * k, w.l[2] + 0.04], inR, { hr: post, hl: frame, sit: 0.05, toeL: 0.6 }));
  }
  // (The hands go from the door frame to the lap, and from there to the control wheel: straight to it, an arm crossed its near side.)
  const p5: V3 = [P[0] + 0.03, seatY + 0.025, P[2]], rest = lap(p5, 0, k), hlEnd = rest.hl, hrEnd = rest.hr, mid: V3 = [post[0] - 0.1, post[1] - 0.2, post[2] - 0.08];
  const low = small ? step[1] - 0.04 : 0.46;
  keys.push(at((t += 0.32), [P[0] + 0.13, seatY + 0.07, P[2]], 6, 0.46, [e.sill + 0.25, low, P[2] - (small ? 0.12 : 0.02)], inR, { hr: mid, hl: frame, sit: 0.2, toeL: 0.6 }));
  const ahead2 = inR[2];
  keys.push(at((t += 0.3), p5, 4, 0.36, [e.sill + 0.2, fl - 0.03, P[2] + 0.22], inR, { hr: mix3(mid, hrEnd, 0.6), hl: frame, sit: 0.4, toeL: 0.35 }));
  keys.push(at((t += 0.25), p5, 3, 0.28, [e.sill + 0.03, fl + 0.07, Math.min(P[2] + 0.42, ahead2 + 0.02)], mix3(inR, end.r, 0.3), { hr: hrEnd, hl: mix3(frame, hlEnd, 0.4), sit: 0.45, toeL: 0.15 }));
  keys.push(at((t += 0.25), p5, 1, 0.16, [e.sill - 0.13, fl + 0.02, Math.min(P[2] + 0.54, ahead2 + 0.1)], mix3(inR, end.r, 0.75), { hr: hrEnd, hl: hlEnd, sit: 0.5 }));
  if (m.seat.hip[0] < 0) {
    // On across to the other front seat.
    const h: V3 = [0, P[1] + 0.05, P[2] - 0.02], z = P[2] + 0.47;
    keys.push(at((t += 0.7), h, 0, 0.3, [0.1, fl, z], [-0.12, fl, z], { ...lap(h, 0, k), sit: 0.5, lift: 0.14 }));
    keys.push({ ...end, t: (t += 0.8), lift: 0.12 });
  } else keys.push({ ...end, t: (t += 0.5) });
  return play(timed(keys), t, m, roof, true);
}

/**
 * Into the stunt biplane, as its pilots do it: from behind the left lower wing, left foot up on the black walkway, push
 * off the ground, stand on the wing holding the handle under the top one, the right leg over the cockpit's edge and its foot
 * on the seat, the left one after it; then, a hand on each side, down into the seat, legs out ahead. ("Step onto the
 * left wing, grab the handhold in the center of the top wing, and swing your right leg over the canopy rail... Stand in
 * the seat with both feet and lower yourself down": AOPA Pilot on getting into a Pitts.)
 */
function overWing(m: SeatMove, end: Key): Script {
  const k = m.scale, A = ANKLE * k, H = (HIP_Y - 0.02) * k, w = m.cabin.door.wing!, { pad, edge, sill, hold, seat } = w, tilt = (pad[1] - edge[1]) / (pad[2] - edge[2]);
  const on = (x: number, z: number): V3 => [x, pad[1] + (z - pad[2]) * tilt + A, z], rail = (sd: number, z: number): V3 => [sd * sill[0], sill[1] + 0.03, z], rim = (sd: number, z: number): V3 => [sd * (sill[0] - 0.05), sill[1] + 0.055, z], open = () => 9;
  const gx = pad[0] + 0.07, gz = edge[2] - 0.27 * k, zs = pad[2] - 0.12, top = on(0, zs)[1] - A, pan = seat[1] - 0.02, S = (x: number, z: number): V3 => [x, pan + A, z], handle: V3 = [hold[0], hold[1] - 0.01, hold[2]];
  const keys = walkUp(m, [gx, 0, gz], 4, 9, m.from[2] > edge[2] - 0.1 ? [[Math.max(m.from[0], 1.1), 0, gz - 0.1]] : []), g = keys[keys.length - 1], L = on(pad[0] + 0.07, zs - 0.02), R = on(pad[0] - 0.07, zs + 0.03);
  const ground = (toe: number): V3 => [g.r[0], A + TOE * Math.sin(toe) * k, g.r[2] + TOE * (1 - Math.cos(toe)) * k], up = top + H, over = sill[1] + 0.07 + A, sz = seat[2] + 0.03, high = Math.max(pan + H, sill[1] + 0.34 * k);
  let t = g.t;
  const at = (dt: number, hip: V3, yaw: number, lean: number, l: V3, r: V3, more: Partial<Key> = {}): void => { t += dt; keys.push({ t, hip, yaw, lean, l, r, ...more }); };
  at(0.5, [gx + 0.01, H, gz + 0.04], 6, 0.16, L, g.r, { lift: 0.13, hr: rail(1, gz + 0.3) });
  at(0.4, [gx, H + 0.07, gz + 0.16], 8, 0.42, L, ground(0.75), { hr: rail(1, gz + 0.38), toeR: 0.75 });
  at(0.42, [pad[0] + 0.05, mix(H, up, 0.72), zs - 0.06], 10, 0.34, L, [pad[0] - 0.05, mix(A, R[1], 0.72), zs - 0.24], { hr: rail(1, zs + 0.08), toeR: 0.5 });
  at(0.4, [pad[0], up - 0.01, zs], 16, 0.1, L, R, { hr: rail(1, zs + 0.02), hl: handle, lift: 0.05 });
  // The right leg over the edge: knee up, foot over it, and down on the seat.
  at(0.5, [pad[0] + 0.03, up + 0.01, zs - 0.03], 36, 0.02, L, [sill[0] + 0.1, over, zs - 0.06], { hr: rail(1, zs - 0.28), hl: handle, lift: 0.1, toeR: 0.25 });
  at(0.42, [pad[0] - 0.06, up, zs - 0.05], 38, 0.08, L, [sill[0] - 0.14, over, sz + 0.02], { hr: rail(1, zs - 0.3), hl: handle, toeR: 0.2 });
  at(0.42, [0.26, Math.max(up, high) - 0.02, mix(zs, sz, 0.5)], 30, 0.2, L, S(-0.07, sz + 0.03), { hr: rail(1, zs - 0.3), hl: handle });
  at(0.45, [0.05, high + 0.02, sz - 0.03], 20, 0.24, [sill[0] + 0.05, over + 0.02, sz - 0.02], S(-0.07, sz + 0.03), { hr: rail(-1, sz - 0.04), hl: handle, lift: 0.16, toeL: 0.3 });
  at(0.45, [0.01, high - 0.03, sz - 0.05], 6, 0.3, S(0.1, sz + 0.03), S(-0.07, sz + 0.03), { hr: rail(-1, sz - 0.06), hl: rail(1, sz - 0.02), lift: 0.14 });
  // Down between the two hands, feet sliding out ahead.
  const e: V3 = end.hip, mid = (a: V3, b: V3, u: number): V3 => [mix(a[0], b[0], u), mix(a[1], b[1], u) + 0.03, mix(a[2], b[2], u)];
  at(0.55, [0, mix(high, e[1], 0.52), e[2] + 0.01], 0, 0.14, mid(S(0.1, sz + 0.1), end.l, 0.4), mid(S(-0.1, sz + 0.1), end.r, 0.34), { hr: rim(-1, sz - 0.1), hl: rim(1, sz - 0.1), sit: 0.2 });
  at(0.5, [0, e[1] + 0.06, e[2] + 0.01], 0, mix(0.1, end.lean, 0.5), mid(S(0.1, sz + 0.1), end.l, 0.9), mid(S(-0.1, sz + 0.1), end.r, 0.86), { hr: [-0.18, sill[1] + 0.06, sz - 0.04], hl: [0.16, sill[1] + 0.06, sz - 0.06], sit: 0.6 });
  // (The hands come in off the edges before they go down to the stick and the throttle: straight there, the left one went through the side.)
  at(0.35, [0, e[1] + 0.01, e[2]], 0, mix(0.12, end.lean, 0.8), end.l, end.r, { hr: [-0.12, sill[1] + 0.06, sz + 0.06], hl: [0.1, sill[1] - 0.02, sz - 0.02], sit: 0.85 });
  keys.push({ ...end, t: (t += 0.6) });
  return play(timed(keys), t, m, open, true);
}

/** Keys with their times in seconds, as fractions of the whole. */
const timed = (keys: Key[]): Key[] => { const T = keys[keys.length - 1].t; return keys.map((q) => ({ ...q, t: q.t / T })); };

/** From where you stand to `to` (by way of `via`), ending facing `yaw`, on your own feet: one after the other, none sliding (times in seconds). */
function walkUp(m: SeatMove, to: V3, yaw: number, roof: number, via: V3[] = []): Key[] {
  const k = m.scale, way = [m.from, ...via, to], legs = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[2] - way[i][2])), far = legs.reduce((a, b) => a + b, 0);
  const at = (f: number): V3 => { let d = f * far, i = 0; while (i < legs.length - 1 && d > legs[i]) d -= legs[i++]; return mix3(way[i], way[i + 1], clamp(d / (legs[i] || 1), 0, 1)); };
  // Facing the way you go on a longer walk; on a short one, round to `yaw` bit by bit.
  const facing = (f: number): number => {
    if (!via.length) return m.yaw + turnBy(m.yaw, yaw) * f;
    const p = at(clamp(f - 0.12, 0, 1)), q = at(clamp(f + 0.12, 0, 1)), go = Math.atan2(-(q[0] - p[0]), q[2] - p[2]) / DEG, a = m.yaw + turnBy(m.yaw, go) * ease(f / 0.15);
    return a + turnBy(a, yaw) * ease((f - 0.8) / 0.2);
  };
  const turn = turnBy(m.yaw, facing(via.length ? 0.15 : 1)), n = Math.max(1, Math.ceil(far / (0.42 * k)), Math.ceil(Math.abs(turnBy(m.yaw, yaw)) / 45)) + 1;
  const pose = (f: number): Key => { const q = stand(0, at(f), facing(f), k); q.lean = under(q.hip[1], roof, m, 0.03); return q; };
  const side = leftOf(m.yaw), next = way[1], first = Math.abs(turn) > 20 ? (turn < 0 ? 0 : 1) : (next[0] - m.from[0]) * side[0] + (next[2] - m.from[2]) * side[2] > 0 ? 0 : 1; // (0: the left foot)
  const keys = [stand(0, m.from, m.yaw, k)], done = [0, 0];
  for (let i = 0; i < n; i++) {
    const foot = (i + first) % 2, was = keys[keys.length - 1];
    done[foot] = Math.min(1, (i + 1) / Math.max(1, n - 1));
    const body = pose((done[0] + done[1]) / 2), there = pose(done[foot]);
    keys.push({ ...body, t: was.t + (via.length ? 0.34 : 0.4), l: foot === 0 ? there.l : was.l, r: foot === 1 ? there.r : was.r, lift: 0.07 * k });
  }
  return keys;
}

// ---------------------------------------------------------------- jumping

/** Two feet pushing off, knees coming up at the top, legs reaching for the ground, knees giving. */
function jump(o: { vy: number; speed: number; phase: number; give: number; crouch: number }): Pose {
  const turns: Pose["turns"] = {}, run = clamp(o.speed / 3, 0, 1), sink = Math.max(o.crouch, o.give);
  if (o.crouch > 0 || o.give > 0) {
    // On the ground: bend at the hips and knees; the arms go back before, down after.
    const walk = gait({ speed: o.speed, phase: o.phase });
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

export const MOVES: Moves | null = { walk: walker, sit, climb, gait, step: stepLength, jump };
