// The sea's surface, along the coast and out at sea, for Google's map. Close to the shore Google's pieces
// lie at sea level, but further out they follow the sea bed: where the two meet there was a step or an
// open edge (owner, 23 Dec 2026: "visible gaps in ocean tiles near Boston"), and flying low out there the
// ground was counted from the sea bed. This fills in the water: a plain blue surface a little under sea
// level (where Google has the sea itself, or land, that is what you see).

import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Vector3, type Scene } from "three";
import { enuFrame, llhFromEcef } from "../geo.ts";

/** How far out it goes (m). */
const REACH = 150_000;
/** How far under sea level it lies here, and how much further with every metre away (the map's far pieces
 *  are rough: a surface at the very same height would show through them in patches). */
const UNDER = 4, SLOPE = 0.0004;

// Sea level on the map's scale (it measures from a smooth Earth) at places along the coasts, m.
const SEA: [number, number, number][] = [
  [47.6, -122.4, -23], [46.2, -124, -23], [43.4, -124.3, -26], [40.8, -124.2, -30], [37.6, -122.5, -33], [34.4, -119.8, -36], [33.7, -118.3, -36], [32.6, -117.2, -35],
  [26, -97.2, -23], [27.8, -97.2, -26], [29.3, -94.8, -27], [29.9, -90, -26], [30.4, -88, -28], [29.7, -85, -27], [27.8, -82.8, -25], [25.8, -80.2, -27], [24.6, -81.8, -23], [28.4, -80.6, -29],
  [30.3, -81.4, -30], [32, -80.9, -32], [32.8, -79.9, -33], [34.2, -77.9, -36], [35.2, -75.6, -38], [36.9, -76, -38], [38.9, -75, -36], [40.6, -73.9, -33], [41.4, -71.4, -30], [42.4, -71, -28.5], [43.6, -70.2, -26], [44.8, -67, -23],
];

/** Sea level on the map's scale near a place on a US coast (good to about 2 m). */
export function seaLevelAt(lat: number, lon: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let sum = 0, w = 0;
  for (const [a, o, h] of SEA) {
    const d2 = (a - lat) ** 2 + ((o - lon) * k) ** 2 + 0.01, q = 1 / (d2 * d2);
    sum += h * q;
    w += q;
  }
  return sum / w;
}

/** The height the sea's surface is drawn at. */
export const seaTop = (lat: number, lon: number): number => seaLevelAt(lat, lon) - UNDER;

const EARTH = 6_371_000;
const RINGS = 40, ROUND = 72;

/** Dark blue from above, paler toward the horizon, as water mirrors the sky at a slant. */
function water(): MeshBasicMaterial {
  const m = new MeshBasicMaterial();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSeaN, vSeaV;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvSeaN = normalMatrix * vec3(0.0, 0.0, 1.0); vSeaV = mvPosition.xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSeaN, vSeaV;").replace("#include <color_fragment>", "#include <color_fragment>\nfloat slant = 1.0 - abs(dot(normalize(vSeaN), normalize(vSeaV)));\ndiffuseColor.rgb *= 1.0 + 1.6 * slant * slant * slant * slant * slant;");
  };
  return m;
}

export class SeaBack {
  private mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private at = new Vector3(Infinity, 0, 0);

  /** `coast`: is there sea near a place (the surface is only drawn there). */
  constructor(scene: Scene, private coast: (lat: number, lon: number) => boolean) {
    // One dish with the Earth's bend, east/north/up around its middle; it is only ever moved.
    const pos = new Float32Array((1 + RINGS * ROUND) * 3), idx: number[] = [];
    for (let r = 1; r <= RINGS; r++) {
      const d = REACH * (r / RINGS) ** 2;
      for (let k = 0; k < ROUND; k++) {
        const a = (k / ROUND) * 2 * Math.PI, i = 1 + (r - 1) * ROUND + k, j = 1 + (r - 1) * ROUND + ((k + 1) % ROUND);
        pos.set([d * Math.cos(a), d * Math.sin(a), -(d * d) / (2 * EARTH) - d * SLOPE], i * 3);
        if (r === 1) idx.push(0, i, j);
        else idx.push(i - ROUND, i, j, i - ROUND, j, j - ROUND);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.mesh = new Mesh(geo, water());
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    // (After the map, so the chip only paints it where a crack is.)
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  /** Every frame: where the camera is, how bright the map's photos are drawn, and whether they are. */
  update(cam: Vector3, bright: Vector3, shown: boolean): void {
    this.mesh.material.color.setRGB(0.012 * bright.x, 0.06 * bright.y, 0.115 * bright.z);
    if (cam.distanceToSquared(this.at) > 2000 * 2000) {
      this.at.copy(cam);
      const { lat, lon } = llhFromEcef(cam);
      this.near = this.coast(lat, lon);
      if (this.near) {
        enuFrame(lat, lon, seaTop(lat, lon), this.mesh.matrix);
        this.mesh.matrixWorldNeedsUpdate = true;
      }
    }
    this.mesh.visible = shown && this.near;
  }

  private near = false;

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
