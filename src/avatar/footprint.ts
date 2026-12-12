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
}

const cache = new Map<string, Promise<{ zMin: number; zMax: number } | null>>();

/** Nose and tail of the model's body (null if the file can't be read). */
function bodyExtent(id: string): Promise<{ zMin: number; zMax: number } | null> {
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
        return Number.isFinite(zMin) ? { zMin, zMax } : null;
      })
      .catch(() => null);
    cache.set(id, p);
  }
  return p;
}

export async function playneFootprint(ac: AircraftDef): Promise<Footprint> {
  const L = ac.shape.length;
  const D = ac.shape.fuselageDiameter;
  const ext = (await bodyExtent(ac.id)) ?? { zMin: -L * 0.55, zMax: L * 0.45 };
  const eye = RIGS[ac.id]?.eye;
  // The tail cone narrows: keep the solid tube a little short of the very tip.
  const zMin = ext.zMin + Math.min(1.2, L * 0.08);
  const zMax = ext.zMax - Math.min(0.4, L * 0.03);
  const radius = D / 2 + 0.05;
  if (ac.id === "ch47") return { zMin, zMax, radius, door: { x: 0, z: ext.zMin - 0.9 } };
  const doorZ = eye ? eye[2] - (ac.kind === "piston" ? 0.1 : 0.6) : zMax - L * 0.2;
  return { zMin, zMax, radius, door: { x: radius + 0.75, z: doorZ } };
}
