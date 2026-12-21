// The ground under Test2's Google map (groundIndex.ts + game/ground.ts), tested against the real
// 3D-tiles loader (3d-tiles-renderer, the same version and plugins as the game) fed a made-up
// map: a quadtree of map pieces over hilly ground around an airport, where the coarse pieces
// sit well ABOVE the real ground (the case that made a coarse piece read as the ground over a
// low playne, owner, 20 Dec) and downloads take time. A frame loop flies a playne over it with
// the main camera looking anywhere (straight up included), and checks what the game would do.

import { beforeAll, describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3, type Object3D } from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import { DownloadPriorityQueue, PriorityQueue } from "3d-tiles-renderer/core";
import { UnloadTilesPlugin } from "3d-tiles-renderer/plugins";
import { ecefFromLLH, enuAxes, llhFromEcef } from "../src/engine/geo.ts";
import { TileGround, fixKnown, probeResolution } from "../src/engine/three/groundIndex.ts";
import { agreedOffset } from "../src/game/groundOffset.ts";
import { GroundContact, NO_GROUND, startHeight, START_WAIT_S, type GroundRead } from "../src/game/ground.ts";
import { airportByCode, ALL_AIRPORTS, type Airport } from "../src/data/airports.ts";
import { bearing, destination, distance, type LatLon } from "../src/sim/geo.ts";

// ---------------------------------------------------------------- frame clock for the loader
const FRAME = 1 / 60;
let simTime = 0;
let rafQueue: (() => void)[] = [];
let rafId = 1;
beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.requestAnimationFrame = (cb: () => void) => {
    rafQueue.push(cb);
    return rafId++;
  };
  g.cancelAnimationFrame = () => {};
  g.window ??= { location: { href: "https://synthetic.test/" }, devicePixelRatio: 1 };
});

// ---------------------------------------------------------------- the made-up map
const DEG = Math.PI / 180;
/** Pieces' error by level: 128 m at the top, 2 m at the finest (level 6, 230 m across). */
const LEVELS = 6;
const errAt = (l: number) => 128 / 2 ** l;
/** Coarse pieces sit this much of their error ABOVE the real ground (the dangerous way). */
const COARSE_HIGH = 0.8;

interface Site {
  ap: Airport;
  base: number;
  /** Real ground (ellipsoid metres). */
  truth(lat: number, lon: number): number;
  west: number;
  south: number;
  east: number;
  north: number;
}

function makeSite(ap: Airport, hills: number): Site {
  const geoid = -30;
  const base = ap.elevFt * 0.3048 + geoid;
  const [a, b] = ap.runway.ends;
  const hdg = bearing(a, b);
  const len = distance(a, b);
  const truth = (lat: number, lon: number) => {
    // Hills everywhere, flattened to the runway's own slope within 150 m of it (and its ends).
    const x = (lon - ap.lon) * 111320 * Math.cos(ap.lat * DEG);
    const y = (lat - ap.lat) * 111320;
    const hill = hills * (Math.sin(x / 900) * Math.cos(y / 1300) + 0.5 * Math.sin((x + y) / 450));
    const p = { lat, lon };
    const d = distance(a, p);
    const along = d * Math.cos((bearing(a, p) - hdg) * DEG);
    const across = Math.abs(d * Math.sin((bearing(a, p) - hdg) * DEG));
    const f = Math.max(0, Math.min(1, along / len));
    const rwy = (a.elevFt + (b.elevFt - a.elevFt) * f) * 0.3048 + geoid;
    const outside = Math.max(across - 150, along < 0 ? -along - 300 : 0, along > len ? along - len - 300 : 0, 0);
    const k = Math.min(1, outside / 400);
    return rwy + (base + hill - rwy) * k;
  };
  // About 14.7 km square around the airport.
  const half = 7350 / 111320;
  return { ap, base, truth, south: ap.lat - half, north: ap.lat + half, west: ap.lon - half / Math.cos(ap.lat * DEG), east: ap.lon + half / Math.cos(ap.lat * DEG) };
}

function tileBounds(site: Site, l: number, i: number, j: number) {
  const n = 2 ** l;
  const w = site.west + ((site.east - site.west) * i) / n;
  const e = site.west + ((site.east - site.west) * (i + 1)) / n;
  const s = site.south + ((site.north - site.south) * j) / n;
  const no = site.south + ((site.north - site.south) * (j + 1)) / n;
  return { w, e, s, n: no };
}

function tileJson(site: Site, l: number, i: number, j: number): unknown {
  const bb = tileBounds(site, l, i, j);
  const children = l < LEVELS ? [0, 1].flatMap((di) => [0, 1].map((dj) => tileJson(site, l + 1, i * 2 + di, j * 2 + dj))) : [];
  return {
    boundingVolume: { region: [bb.w * DEG, bb.s * DEG, bb.e * DEG, bb.n * DEG, site.base - 400, site.base + 600] },
    geometricError: errAt(l),
    refine: "REPLACE",
    content: { uri: `t/${l}/${i}/${j}.syn` },
    children,
  };
}

/** A map piece: a 17 x 17 grid over its square, coarse ones sampled sparsely and lifted. */
function tileMesh(site: Site, l: number, i: number, j: number): Object3D {
  const bb = tileBounds(site, l, i, j);
  const N = 17;
  const lift = l === LEVELS ? 0 : COARSE_HIGH * errAt(l);
  const centre = ecefFromLLH((bb.s + bb.n) / 2, (bb.w + bb.e) / 2, site.base);
  const pos = new Float32Array(N * N * 3);
  const v = new Vector3();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const lat = bb.s + ((bb.n - bb.s) * y) / (N - 1);
      const lon = bb.w + ((bb.e - bb.w) * x) / (N - 1);
      ecefFromLLH(lat, lon, site.truth(lat, lon) + lift, v).sub(centre);
      pos.set([v.x, v.y, v.z], (y * N + x) * 3);
    }
  const idx: number[] = [];
  for (let y = 0; y < N - 1; y++)
    for (let x = 0; x < N - 1; x++) {
      const a = y * N + x;
      idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new Mesh(g, new MeshBasicMaterial());
  m.position.copy(centre);
  const grp = new Group();
  grp.add(m);
  return grp;
}

/** The loader, with downloads that take `latency` seconds (one at a time per piece). */
class SyntheticMap {
  tiles: TilesRenderer;
  pending: { at: number; resolve: () => void }[] = [];
  downloads = 0;
  /** Pieces finer than this level fail to download (a map with nothing finer there). */
  failBelow = Infinity;
  constructor(readonly site: Site, latency = 0.5, cacheMB = 160) {
    const tiles = new TilesRenderer("https://synthetic.test/root.json");
    // Each made-up map gets its own work lines (the loader shares one between maps by default,
    // and a map thrown away mid-download would hold it up for the next test).
    tiles.downloadQueue = new DownloadPriorityQueue();
    tiles.parseQueue = new PriorityQueue();
    tiles.processNodeQueue = new PriorityQueue();
    const self = this;
    tiles.registerPlugin({
      name: "SYNTHETIC",
      fetchData(url: string) {
        if (url.endsWith("root.json")) return Promise.resolve({ asset: { version: "1.0" }, geometricError: 256, root: tileJson(site, 0, 0, 0) });
        self.downloads++;
        const lv = /t\/(\d+)\//.exec(url);
        if (lv && +lv[1] > self.failBelow) return Promise.resolve(new Response(null, { status: 404 }));
        return new Promise<ArrayBuffer>((r) => self.pending.push({ at: simTime + latency, resolve: () => r(new TextEncoder().encode(url).buffer as ArrayBuffer) }));
      },
      parseToMesh(buffer: ArrayBuffer) {
        const url = new TextDecoder().decode(buffer);
        const m = /t\/(\d+)\/(\d+)\/(\d+)\.syn/.exec(url)!;
        return Promise.resolve(tileMesh(site, +m[1], +m[2], +m[3]));
      },
    } as never);
    // As in the game (google.ts): hidden pieces give their graphics memory back.
    tiles.registerPlugin(new UnloadTilesPlugin({ delay: 0, bytesTarget: 32e6 }));
    tiles.lruCache.minBytesSize = cacheMB * 0.75 * 1e6;
    tiles.lruCache.maxBytesSize = cacheMB * 1e6;
    tiles.parseQueue.maxJobs = 1;
    tiles.downloadQueue.maxJobsPerOrigin = 6;
    this.tiles = tiles;
  }

  /** Downloads still on their way finish (the loader shares its download line between maps). */
  dispose(): void {
    this.tiles.dispose();
    for (const p of this.pending) p.resolve();
    this.pending = [];
  }

  /** One frame: finished downloads arrive, scheduled work runs, the loader updates. */
  async frame(): Promise<void> {
    simTime += FRAME;
    const due = this.pending.filter((p) => p.at <= simTime);
    this.pending = this.pending.filter((p) => p.at > simTime);
    for (const p of due) p.resolve();
    for (let k = 0; k < 4; k++) {
      await Promise.resolve();
      const q = rafQueue;
      rafQueue = [];
      for (const cb of q) cb();
    }
    this.tiles.update();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** The camera a playne's chase view or free look would have. */
function mainCamera(): PerspectiveCamera {
  return new PerspectiveCamera(55, 4 / 3, 1, 160000);
}
function aim(cam: PerspectiveCamera, p: LatLon, alt: number, heading: number, pitchDeg: number): void {
  const e = new Vector3(), n = new Vector3(), u = new Vector3();
  enuAxes(p.lat, p.lon, e, n, u);
  // 30 m behind and 8 m above the playne.
  const fwd = n.clone().multiplyScalar(Math.cos(heading * DEG)).addScaledVector(e, Math.sin(heading * DEG));
  ecefFromLLH(p.lat, p.lon, alt, cam.position).addScaledVector(fwd, -30).addScaledVector(u, 8);
  const look = fwd.clone().multiplyScalar(Math.cos(pitchDeg * DEG)).addScaledVector(u, Math.sin(pitchDeg * DEG));
  cam.up.copy(u);
  cam.lookAt(cam.position.clone().add(look));
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
}

/** The old reading (until 21 Dec): the first map piece a ray hits among those drawn. */
function oldReading(tiles: TilesRenderer, p: LatLon): number | undefined {
  const ray = new Raycaster();
  const up = new Vector3();
  enuAxes(p.lat, p.lon, undefined, undefined, up);
  ray.set(ecefFromLLH(p.lat, p.lon, 9000), up.clone().negate());
  ray.far = 12000;
  const hits = ray.intersectObject(tiles.group, true);
  return hits.length ? llhFromEcef(hits[0].point).height : undefined;
}

const sites: Site[] = [];

interface FlightLog {
  /** Frames where the game would have touched ground above the real ground under the playne. */
  falseContacts: number;
  /** The same, with the old reading. */
  oldFalseContacts: number;
  /** Frames where the real ground came within 1 m of the wheels and the game had nothing to touch. */
  missedContacts: number;
  known: number;
  frames: number;
  worstKnownErr: number;
  revealed: number;
}

/**
 * Fly in a straight line, `agl` metres above the REAL ground, at `speed` m/s, the main camera
 * pitched `pitch` degrees (90 = straight up), the ground camera following as in the game.
 */
async function fly(map: SyntheticMap, ground: TileGround, from: LatLon, heading: number, speed: number, agl: number, pitch: number, seconds: number, opts: { errorTarget?: number; follow?: boolean } = {}): Promise<FlightLog> {
  const cam = mainCamera();
  map.tiles.setCamera(cam);
  map.tiles.setResolution(cam, 1024, 768);
  map.tiles.errorTarget = opts.errorTarget ?? 14;
  const contact = new GroundContact();
  const log: FlightLog = { falseContacts: 0, oldFalseContacts: 0, missedContacts: 0, known: 0, frames: 0, worstKnownErr: 0, revealed: 0 };
  const east = speed * Math.sin(heading * DEG);
  const north = speed * Math.cos(heading * DEG);
  for (let t = 0; t < seconds; t += FRAME) {
    const p = destination(from, heading, speed * t);
    const real = map.site.truth(p.lat, p.lon);
    const alt = real + agl;
    aim(cam, p, alt, heading, pitch);
    if (opts.follow !== false) ground.follow(p.lat, p.lon, east, north);
    await map.frame();
    const f = ground.fix(p.lat, p.lon);
    const read: GroundRead = { h: f?.h ?? real, known: fixKnown(f) };
    const c = contact.step(read, alt, false);
    log.frames++;
    if (read.known) {
      log.known++;
      log.worstKnownErr = Math.max(log.worstKnownErr, Math.abs(read.h - real));
    }
    if (c.revealed) log.revealed++;
    // Touching ground while the real ground is more than 0.5 m below the wheels: a false landing.
    if (c.ground >= alt && real < alt - 0.5) log.falseContacts++;
    if (c.ground === NO_GROUND && agl < 1) log.missedContacts++;
    const old = oldReading(map.tiles, p);
    if (old !== undefined && old >= alt && real < alt - 0.5) log.oldFalseContacts++;
  }
  map.tiles.deleteCamera(cam);
  return log;
}

async function warm(map: SyntheticMap, p: LatLon, alt: number, seconds = 3): Promise<void> {
  const cam = mainCamera();
  map.tiles.setCamera(cam);
  map.tiles.setResolution(cam, 1024, 768);
  aim(cam, p, alt, 0, -20);
  for (let t = 0; t < seconds; t += FRAME) await map.frame();
  map.tiles.deleteCamera(cam);
}

describe("ground under Google's 3D map (Test2)", () => {
  const tri = () => sites[0] ?? (sites[0] = makeSite(airportByCode("TRI"), 120));

  it("F-16 at 50 ft near Tri-Cities, free look straight up: the old reading lands it, the new one never does", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    // Just arrived (only coarse pieces loaded yet), 15 m up at 300 m/s, looking straight up.
    const start = destination(site.ap, 200, 5000);
    const log = await fly(map, ground, start, 20, 300, 15, 90, 30);
    // The old way: a coarse piece above the playne, read as the ground (the "great landing").
    expect(log.oldFalseContacts).toBeGreaterThan(0);
    // The new way: never.
    expect(log.falseContacts).toBe(0);
    expect(log.revealed).toBe(0);
    // Known readings are within the fine pieces' error of the real ground.
    expect(log.worstKnownErr).toBeLessThan(4);
    console.log("TRI F-16 50 ft looking up:", log);
    ground.dispose();
    map.dispose();
  }, 120_000);

  it("free look in every direction, low and fast and slow, over hills: never a false landing", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    const start = destination(site.ap, 120, 4000);
    await warm(map, start, site.truth(start.lat, start.lon) + 50);
    const runs: [number, number, number, number][] = [
      // speed m/s, agl m, camera pitch, heading
      [300, 15, 90, 300],
      [300, 60, -60, 260],
      [120, 10, 45, 330],
      [70, 5, 90, 30],
      [350, 25, 0, 200],
      [200, 40, -89, 90],
    ];
    let p = start;
    for (const [speed, agl, pitch, hdg] of runs) {
      const log = await fly(map, ground, p, hdg, speed, agl, pitch, 8, { errorTarget: speed > 250 ? 36 : 14 });
      expect(log.falseContacts, `${speed} m/s, ${agl} m, pitch ${pitch}`).toBe(0);
      expect(log.revealed).toBe(0);
      if (log.known) expect(log.worstKnownErr).toBeLessThan(4);
      console.log(`run ${speed} m/s ${agl} m pitch ${pitch}:`, { known: `${log.known}/${log.frames}`, old: log.oldFalseContacts, worstKnownErr: log.worstKnownErr.toFixed(2) });
      p = destination(p, hdg, speed * 8);
    }
    ground.dispose();
    map.dispose();
  }, 240_000);

  it("landing with free look up: the ground under the wheels is known in time, at the real height", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    const [a, b] = site.ap.runway.ends;
    const hdg = bearing(a, b);
    // From 1.5 km out, 3-degree glide path, 70 m/s, camera looking straight up the whole way.
    const from = destination(a, hdg + 180, 1500);
    await warm(map, from, site.truth(from.lat, from.lon) + 80);
    const cam = mainCamera();
    map.tiles.setCamera(cam);
    map.tiles.setResolution(cam, 1024, 768);
    const contact = new GroundContact();
    let touched: { alt: number; real: number } | null = null;
    for (let t = 0; t < 40 && !touched; t += FRAME) {
      const p = destination(from, hdg, 70 * t);
      const realAtTd = site.truth(a.lat, a.lon);
      const alt = Math.max(site.truth(p.lat, p.lon) - 0.2, realAtTd + (1500 + 300 - 70 * t) * Math.tan(3 * DEG));
      aim(cam, p, alt, hdg, 90);
      ground.follow(p.lat, p.lon, 70 * Math.sin(hdg * DEG), 70 * Math.cos(hdg * DEG));
      await map.frame();
      const f = ground.fix(p.lat, p.lon);
      const c = contact.step({ h: f?.h ?? NaN, known: fixKnown(f) }, alt, false);
      if (c.ground >= alt) touched = { alt, real: site.truth(p.lat, p.lon) };
    }
    expect(touched).not.toBeNull();
    // Touched down at the real runway (not on a coarse piece above it, not after sinking in).
    expect(Math.abs(touched!.alt - touched!.real)).toBeLessThan(0.6);
    map.tiles.deleteCamera(cam);
    ground.dispose();
    map.dispose();
  }, 120_000);

  it("graphics reset: the shapes stay readable (no reading changes)", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    await warm(map, site.ap, site.base + 100);
    for (let k = 0; k < 300; k++) {
      ground.follow(site.ap.lat, site.ap.lon);
      await map.frame();
    }
    const spots = [site.ap, destination(site.ap, 45, 60), destination(site.ap, 200, 90)];
    const before = spots.map((p) => ground.fix(p.lat, p.lon));
    expect(before.every((f) => fixKnown(f))).toBe(true);
    // What the browser does when the graphics chip is taken away: every buffer on it is lost.
    map.tiles.forEachLoadedModel((scene: Object3D) =>
      scene.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as MeshBasicMaterial).dispose();
        }
      }),
    );
    const after = spots.map((p) => ground.fix(p.lat, p.lon));
    expect(after.map((f) => f!.h)).toEqual(before.map((f) => f!.h));
    ground.dispose();
    map.dispose();
  }, 60_000);

  it("where the map has nothing finer (finer pieces fail), the coarse piece drawn counts once the map settles", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    map.failBelow = 4;
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    const spot = destination(site.ap, 300, 2500);
    let first: number | null = null;
    for (let t = 0; t < 12; t += FRAME) {
      ground.follow(spot.lat, spot.lon);
      await map.frame();
      if (first === null && fixKnown(ground.fix(spot.lat, spot.lon))) first = t;
    }
    const f = ground.fix(spot.lat, spot.lon);
    expect(fixKnown(f)).toBe(true);
    expect(f!.err).toBe(errAt(4));
    // What's drawn there is that piece: the reading is its surface.
    expect(Math.abs(f!.h - (site.truth(spot.lat, spot.lon) + COARSE_HIGH * errAt(4)))).toBeLessThan(6);
    console.log(`nothing finer: known after ${first?.toFixed(1)} s (piece error ${f!.err} m)`);
    ground.dispose();
    map.dispose();
  }, 60_000);

  it("the ground camera keeps the map's memory small", async () => {
    const site = tri();
    const map = new SyntheticMap(site);
    const ground = new TileGround(map.tiles, () => simTime * 1000);
    const p = destination(site.ap, 200, 3000);
    await warm(map, p, site.base + 100);
    const log = await fly(map, ground, p, 20, 300, 30, 90, 10, { errorTarget: 36 });
    const pieces = ground.size;
    const mb = map.tiles.lruCache.cachedBytes / 1e6;
    console.log(`after 10 s at 300 m/s looking up: ${pieces} pieces indexed, ${mb.toFixed(1)} MB, ${map.downloads} downloads`, { known: `${log.known}/${log.frames}` });
    expect(pieces).toBeLessThan(400);
    expect(log.falseContacts).toBe(0);
    ground.dispose();
    map.dispose();
  }, 120_000);
});

describe("runway starts: never under the map", () => {
  const boulder: Airport = {
    ...airportByCode("TRI"),
    code: "BDU",
    lat: 40.0394,
    lon: -105.2258,
    elevFt: 5288,
    runway: {
      ends: [
        { id: "8", spoken: "eight", lat: 40.0389, lon: -105.2323, elevFt: 5280 },
        { id: "26", spoken: "two six", lat: 40.0399, lon: -105.2193, elevFt: 5288 },
      ],
      lengthFt: 4100,
      widthFt: 75,
      preferred: "26",
    },
  };
  const codes = ["TRI", "LGA", "DEN", "SLC", "BDU"];
  for (const code of codes) {
    it(`${code}: measured runway ends are known and the line-up sits on the real runway`, async () => {
      const ap = code === "BDU" ? boulder : ALL_AIRPORTS.find((a) => a.code === code)!;
      const site = makeSite(ap, code === "LGA" ? 15 : 120);
      const map = new SyntheticMap(site, 0.8);
      const ground = new TileGround(map.tiles, () => simTime * 1000);
      // The playne is far away (another airport): only the measuring cameras load pieces here.
      const ends = ap.runway.ends;
      let running = true;
      const pump = (async () => {
        while (running) await map.frame();
      })();
      const fixes = await ground.measure(ends, { perBatch: 2, maxMs: 30_000, wait: () => new Promise((r) => setTimeout(r, 0)) });
      running = false;
      await pump;
      for (let k = 0; k < 2; k++) {
        expect(fixKnown(fixes[k]), `${code} end ${k}`).toBe(true);
        expect(Math.abs(fixes[k]!.h - site.truth(ends[k].lat, ends[k].lon))).toBeLessThan(0.6);
      }
      // Line-up 60 m down the runway: the start waits until the ground there is known.
      const hdg = bearing(ends[0], ends[1]);
      const spot = destination(ends[0], hdg, 60);
      let placed: { h: number; sure: boolean; waited: number } | null = null;
      for (let t = 0; t < START_WAIT_S + 1 && !placed; t += FRAME) {
        ground.follow(spot.lat, spot.lon);
        await map.frame();
        const f = ground.fix(spot.lat, spot.lon);
        const r = startHeight({ read: { h: f?.h ?? NaN, known: fixKnown(f) }, runway: null, waitedS: t });
        if (r.ready) placed = { h: r.h, sure: r.sure, waited: t };
      }
      expect(placed?.sure).toBe(true);
      const real = site.truth(spot.lat, spot.lon);
      // On the real runway: never under it, at most a few centimetres above.
      expect(placed!.h).toBeGreaterThan(real - 0.3);
      expect(placed!.h).toBeLessThan(real + 0.6);
      console.log(`${code}: ends known, line-up after ${placed!.waited.toFixed(1)} s, ${(placed!.h - real).toFixed(2)} m from the real runway`);
      ground.dispose();
      map.dispose();
    }, 120_000);
  }

  for (const code of codes) {
    it(`${code}: line-up straight after a jump there (nothing measured): waits, then sits on the real runway`, async () => {
      const ap = code === "BDU" ? boulder : ALL_AIRPORTS.find((a) => a.code === code)!;
      const site = makeSite(ap, code === "LGA" ? 15 : 120);
      const map = new SyntheticMap(site, 0.8);
      const ground = new TileGround(map.tiles, () => simTime * 1000);
      const [a, b] = ap.runway.ends;
      const hdg = bearing(a, b);
      const len = distance(a, b);
      // The runway's line from its published heights (nothing measured), 15 m off the drawn one.
      const line = (along: number) => (a.elevFt + (b.elevFt - a.elevFt) * (along / len)) * 0.3048 - 30 + 15;
      const spot = destination(a, hdg, 60);
      const cam = mainCamera();
      map.tiles.setCamera(cam);
      map.tiles.setResolution(cam, 1024, 768);
      let placed: { h: number; sure: boolean; waited: number } | null = null;
      for (let t = 0; t < START_WAIT_S + 1 && !placed; t += FRAME) {
        aim(cam, spot, line(60) + 3, hdg, 0);
        ground.follow(spot.lat, spot.lon);
        await map.frame();
        // As holdGround does: readings every 10 m along the runway and 8 m either side, known
        // ones only, against the runway's line; ready when three or more agree.
        const offs: number[] = [];
        const spots: [number, number][] = [[0, -8], [0, 8]];
        for (let k = -3; k <= 3; k++) spots.push([k * 10, 0]);
        for (const [ds, x] of spots) {
          const q = destination(destination(a, hdg, 60 + ds), hdg + 90, x);
          const f = ground.fix(q.lat, q.lon);
          if (fixKnown(f) && Math.abs(f.h - line(60 + ds)) < 150) offs.push(f.h - line(60 + ds));
        }
        const pick = agreedOffset(offs);
        const f = ground.fix(spot.lat, spot.lon);
        const h = pick.agreed ? line(60) + pick.off : f?.h ?? line(60);
        const r = startHeight({ read: { h, known: pick.agreed }, runway: { agreed: pick.agreed, measured: false, line: line(60) }, waitedS: t });
        if (r.ready) placed = { h: r.h, sure: r.sure, waited: t };
      }
      expect(placed?.sure).toBe(true);
      const real = site.truth(spot.lat, spot.lon);
      expect(placed!.h).toBeGreaterThan(real - 0.3);
      expect(placed!.h).toBeLessThan(real + 0.6);
      console.log(`${code} after a jump: placed after ${placed!.waited.toFixed(1)} s, ${(placed!.h - real).toFixed(2)} m from the real runway`);
      map.tiles.deleteCamera(cam);
      ground.dispose();
      map.dispose();
    }, 120_000);
  }

  it("a start whose ground never becomes known waits, then starts above the guess, not under", () => {
    const coarse: GroundRead = { h: 300, known: false };
    expect(startHeight({ read: coarse, runway: { agreed: false, measured: false, line: 305 }, waitedS: 5 }).ready).toBe(false);
    const late = startHeight({ read: coarse, runway: { agreed: false, measured: false, line: 305 }, waitedS: START_WAIT_S });
    expect(late.ready).toBe(true);
    expect(late.sure).toBe(false);
    expect(late.h).toBeGreaterThan(305);
  });
});

describe("contact rules (ground.ts)", () => {
  it("unknown ground in the air: nothing to touch; parked: stays put", () => {
    const c = new GroundContact();
    expect(c.step({ h: 500, known: false }, 480, false).ground).toBe(NO_GROUND);
    expect(c.step({ h: 500, known: false }, 480, true).ground).toBe(480);
  });

  it("known ground appearing above a playne in the air is flagged (not a landing)", () => {
    const c = new GroundContact();
    c.step({ h: 400, known: false }, 380, false);
    const r = c.step({ h: 395, known: true }, 380, false);
    expect(r.revealed).toBe(true);
    // A normal touchdown on known ground isn't.
    const d = new GroundContact();
    d.step({ h: 380, known: true }, 382, false);
    expect(d.step({ h: 380, known: true }, 379.9, false).revealed).toBe(false);
  });

  it("probe cameras ask for about 1.5 m pieces at any detail setting", () => {
    // error in pixels = 1.5 m / (400 m * 2 tan 20 deg / resolution)
    for (const t of [8, 14, 36, 72]) {
      const [r] = probeResolution(400, t);
      const px = (1.5 * r) / (400 * 2 * Math.tan(20 * DEG));
      expect(px).toBeGreaterThan(t * 0.95);
      expect(px).toBeLessThan(t * 1.05);
    }
  });
});
