// Where a playne's fuselage is and where its door is, for walking around it. The fuselage's
// length comes from the model file itself (the "body" part's extent, nose to tail), so it is
// right for every playne without a hand-made table. The door: beside the cockpit on the left
// for the playnes (the pilot's side), the rear ramp on the Chinook.

import { asset } from "../assets.ts";
import type { AircraftDef } from "../data/aircraft.ts";
import { RIGS } from "../data/rigs.ts";

export interface Footprint {
  /** Fuselage from tail (zMin) to nose (zMax), metres along the playne; radius. */
  zMin: number;
  zMax: number;
  radius: number;
  /** Door, in the playne's frame: x to its left, z forward (metres). */
  door: { x: number; z: number };
  /** A high wing over your head (the Cessna): its underside height and where it is (playne frame). */
  wing?: Wing;
  /** Wings too low to walk under (the stunt biplane): solid out to `half` each side, between z0 and z1 along the playne. */
  low?: LowWing;
}
export interface LowWing {
  half: number;
  z0: number;
  z1: number;
}

export interface Wing {
  /** Underside, above the wheels (m). */
  y: number;
  /** Trailing and leading edge along the playne, and half the span (m). */
  z0: number;
  z1: number;
  half: number;
}

const cache = new Map<string, Promise<{ zMin: number; zMax: number; wing: Wing | null } | null>>();

/** Nose and tail of the model's body (null if the file can't be read). */
function bodyExtent(id: string): Promise<{ zMin: number; zMax: number; wing: Wing | null } | null> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(asset(`models/${id}.glb`))
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const dv = new DataView(buf);
        const len = dv.getUint32(12, true);
        const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))) as {
          nodes: { name?: string; mesh?: number; children?: number[]; translation?: number[] }[];
          meshes: { primitives: { attributes: { POSITION: number } }[] }[];
          accessors: { min?: number[]; max?: number[] }[];
        };
        const body = json.nodes.find((n) => n.name === "body");
        if (!body) return null;
        let zMin = Infinity, zMax = -Infinity;
        const visit = (n: (typeof json.nodes)[number]) => {
          if (n.mesh !== undefined)
            for (const prim of json.meshes[n.mesh].primitives) {
              const a = json.accessors[prim.attributes.POSITION];
              const t = n.translation?.[2] ?? 0;
              if (a.min && a.max) {
                zMin = Math.min(zMin, a.min[2] + t);
                zMax = Math.max(zMax, a.max[2] + t);
              }
            }
          for (const c of n.children ?? []) visit(json.nodes[c]);
        };
        visit(body);
        // The flaps sit along the wing's trailing edge: they give its height and where it starts.
        let wing: Wing | null = null;
        const flap = json.nodes.find((n) => n.name === "flapL");
        const fa = flap?.mesh !== undefined ? json.accessors[json.meshes[flap.mesh].primitives[0].attributes.POSITION] : undefined;
        if (flap && fa?.min && fa.max) {
          const t = flap.translation ?? [0, 0, 0];
          wing = { y: fa.min[1] + t[1], z0: fa.min[2] + t[2] - 0.1, z1: fa.min[2] + t[2] + 1.75, half: 0 };
        }
        return Number.isFinite(zMin) ? { zMin, zMax, wing } : null;
      })
      .catch(() => null);
    cache.set(id, p);
  }
  return p;
}

export async function playneFootprint(ac: AircraftDef): Promise<Footprint> {
  const L = ac.shape.length;
  const D = ac.shape.fuselageDiameter;
  const ext = (await bodyExtent(ac.id)) ?? { zMin: -L * 0.55, zMax: L * 0.45, wing: null };
  const eye = RIGS[ac.id]?.eye;
  // The tail cone narrows: keep the solid tube a little short of the very tip.
  let zMin = ext.zMin + Math.min(1.2, L * 0.08);
  const zMax = ext.zMax - Math.min(0.4, L * 0.03);
  const radius = D / 2 + 0.05;
  // A ramp that comes down well ahead of the tail (the Osprey's): the tail is overhead there, and the solid tube ends by the
  // ramp's foot. (It went on to the tail, so nobody could walk up to the ramp. Owner, 29 Dec 2026.)
  const ramp = RIGS[ac.id]?.cabin?.ramp;
  if (ramp && zMin < ramp.foot[0] - 0.25) zMin = Math.min(ramp.foot[0] - 0.6 + radius, zMax);
  if (ac.kind === "helicopter") return { zMin, zMax, radius, door: { x: 0, z: ext.zMin - 0.9 } };
  const doorZ = eye ? eye[2] - (ac.kind === "piston" ? 0.1 : 0.6) : zMax - L * 0.2;
  const wing = ac.shape.wing === "high" && ext.wing ? { ...ext.wing, half: ac.shape.span / 2 } : undefined;
  // Two wings, the lower one knee-high and the upper one at head height: you walk round them, and climb in from behind.
  // (Starting outside, the pilot stood in the middle of them, head through the upper one. 2 Jan 2027.)
  const step = RIGS[ac.id]?.cabin?.door.wing, low = step ? { half: ac.shape.span / 2 + 0.02, z0: step.edge[2] - 0.02, z1: 0.16 } : undefined;
  return { zMin, zMax, radius, door: { x: radius + 0.75, z: doorZ }, wing, low };
}
