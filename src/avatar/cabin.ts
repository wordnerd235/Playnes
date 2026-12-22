// Placing your avatar in a playne: the playne's own frame (glTF: x left, y up, z forward) to
// Cesium's model frame (x forward, y left, z up), seats, and the pose for sitting in one.

import { Cartesian3, Matrix3, Matrix4 } from "cesium";
import type { CabinSeat, SeatRig } from "../data/rigTypes.ts";
import { CROWN_LEAN, EYE_IN_HEAD, JOINTS } from "./rig.ts";
import { headTop, sitPose, type Pose, type V3 } from "./pose.ts";

const DEG = Math.PI / 180;

/** A playne-frame point as Cesium model-frame coordinates. */
export function toModel(p: ArrayLike<number>): Cartesian3 {
  return new Cartesian3(p[2], p[0], p[1]);
}

/** The avatar standing with its feet at p (playne frame), facing yaw degrees right of the nose. */
export function localMatrix(p: ArrayLike<number>, yawDeg: number): Matrix4 {
  return Matrix4.fromRotationTranslation(Matrix3.fromRotationZ(-yawDeg * DEG), toModel(p));
}

/** Where the avatar's feet go (its origin) for its hips to sit on the seat's hip point. */
export function seatRoot(hip: ArrayLike<number>, scale: number): V3 {
  return [hip[0], hip[1] - JOINTS.hips[1] * scale, hip[2]];
}

/** A playne-frame point in the seated avatar's own frame (metres at scale 1). */
function inAvatar(p: ArrayLike<number>, root: V3, facing: number, scale: number): V3 {
  // The avatar's left (+x) and forward (+z), in the playne's frame, for this facing.
  const c = Math.cos(facing * DEG), s = Math.sin(facing * DEG);
  const dx = p[0] - root[0], dz = p[2] - root[2];
  return [(dx * c + dz * s) / scale, (p[1] - root[1]) / scale, (-dx * s + dz * c) / scale];
}

/**
 * How big the avatar sits in a seat (its scale times this): under a low roof (the Cessna's) a
 * tall avatar sits a little smaller, so its head stays inside. Crown above the hips, at scale 1:
 * the back (leaning with the seat) plus the head.
 */
export function seatFit(seat: { hip: number[]; rec: number; headroom?: number }, scale: number, hat = "pilotCap"): number {
  if (!seat.headroom) return 1;
  const neck = JOINTS.hips[1] + JOINTS.torso[1] + JOINTS.head[1]; // head joint height, standing
  const s = Math.sin(seat.rec), lift = CROWN_LEAN[0] * s + CROWN_LEAN[1] * s * s;
  const crown = ((JOINTS.torso[1] + JOINTS.head[1]) * Math.cos(seat.rec) + headTop(hat) - neck + lift) * scale;
  return Math.max(0.6, Math.min(1, (seat.headroom - seat.hip[1]) / crown));
}

/** Sitting in a seat: hands on the controls and feet on the pedals in the pilot's seat. */
export function seatPose(seat: { hip: number[]; rec: number; facing?: number; headroom?: number; floor?: number; feet?: number[][] }, scale0: number, pilot?: SeatRig, lookPitch = 0, hat?: string): Pose {
  const scale = scale0 * seatFit(seat, scale0, hat);
  const root = seatRoot(seat.hip, scale);
  const facing = seat.facing ?? 0;
  const floor = (seat.floor ?? 0.5) / scale; // most seats are built with the hip point half a metre above the floor
  if (pilot) {
    return sitPose({
      rec: seat.rec,
      hands: pilot.hands.map((h) => inAvatar(h, root, facing, scale)),
      feet: pilot.feet.map((h) => inAvatar(h, root, facing, scale)),
      lookPitch,
    });
  }
  return sitPose({ rec: seat.rec, floor, feet: seat.feet?.map((f) => inAvatar(f, root, facing, scale)), lookPitch });
}

/** The pilot's seat as a cabin seat (playnes without a cabin layout have only this). */
export function pilotSeatOf(seat: SeatRig): CabinSeat {
  return { kind: "pilot", hip: seat.hip, facing: 0, rec: seat.rec };
}

/** The seated avatar's local matrix (feet origin, facing the seat's way; smaller under a low roof). */
export function seatMatrix(seat: { hip: number[]; rec: number; facing?: number; headroom?: number }, scale: number, hat?: string): Matrix4 {
  const k = seatFit(seat, scale, hat);
  const m = localMatrix(seatRoot(seat.hip, scale * k), seat.facing ?? 0);
  return k < 1 ? Matrix4.multiplyByUniformScale(m, k, m) : m;
}

/** Eye position of a seated avatar (playne frame), roughly: above the hips, leaning back with the seat. */
export function seatedEye(seat: { hip: number[]; rec: number; facing?: number; headroom?: number }, scale0: number, hat?: string): V3 {
  const scale = scale0 * seatFit(seat, scale0, hat);
  const up = (JOINTS.torso[1] + JOINTS.head[1] + EYE_IN_HEAD[1]) * scale;
  const a = (seat.facing ?? 0) * DEG, fwd = 0.2 * scale - up * Math.sin(seat.rec * 0.4);
  return [seat.hip[0] - Math.sin(a) * fwd, seat.hip[1] + up * Math.cos(seat.rec * 0.4), seat.hip[2] + Math.cos(a) * fwd];
}
