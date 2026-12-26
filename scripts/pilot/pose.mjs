// Test3's pilot, posed by the game's own code, written out as plain shapes for check.py.
//   node scripts/pilot/pose.mjs <out folder> seats [playne ids...]     every seat of every playne
//   node scripts/pilot/pose.mjs <out folder> climb <playne id>        getting out through a car-style door
//   node scripts/pilot/pose.mjs <out folder> walk [playne ids...]      up the steps, through the cabin and
//     back out, sitting in every seat on the way, driven by the game's own walker (walk.py checks it)
//   OLD=1 ...                                                         the other copies' avatar, to compare
//   node scripts/pilot/pose.mjs <out folder> stand                     standing, walking, ducking
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
const OLD = !!process.env.OLD;
process.env.PLAYNES_TEST = OLD ? "2" : "3";
process.env.PLAYNES_ENGINE = "three";
const [out, what, ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error" });
const load = (f) => server.ssrLoadModule(f);
const [{ readKit, joinPieces, piecesOf }, { DEFAULT_LOOK, bodySize }, rig, pose, cabin, { RIGS }] = await Promise.all(["/src/next/pilot.ts", "/src/avatar/look.ts", OLD ? "/src/avatar/rig.ts" : "/src/next/rig.ts", "/src/avatar/pose.ts", "/src/avatar/cabin.ts", OLD ? "/src/data/rigs.ts" : "/src/next/rigs.ts"].map(load));
const build = OLD && (await load("/src/avatar/build.ts"));
const file = readFileSync("public-next/models/pilot-kit.glb"), kit = readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const turn = ([x, z, y]) => mul(turn2(x, z), y ? [Math.cos(y), 0, -Math.sin(y), 0, 0, 1, 0, 0, Math.sin(y), 0, Math.cos(y), 0, 0, 0, 0, 1] : move(0, 0, 0));
const turn2 = (x, z) => { const c = Math.cos(x), s = Math.sin(x), C = Math.cos(z), S = Math.sin(z); return mul([C, S, 0, 0, -S, C, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const models = new Map();
function model(look) {
  const key = piecesOf(look).join();
  if (!models.has(key)) {
    const g = joinPieces(kit, piecesOf(look), "_ROUND", null), n = new DataView(g.buffer).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(g.subarray(20, 20 + n)));
    const get = (i, T, w) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView]; return new T(g.buffer.slice(28 + n + v.byteOffset, 28 + n + v.byteOffset + a.count * w * T.BYTES_PER_ELEMENT)); };
    const a = j.meshes[0].primitives[0].attributes;
    models.set(key, { j, pos: get(a.POSITION, Float32Array, 3), jo: get(a.JOINTS_0, Uint8Array, 4), we: get(a.WEIGHTS_0, Uint8Array, 4), idx: Uint16Array.from(j.meshes.flatMap((m) => [...get(m.primitives[0].indices, Uint16Array, 1)])), ibm: get(j.skins[0].inverseBindMatrices, Float32Array, 16) });
  }
  return models.get(key);
}
/** The posed body: points in the avatar's frame, and the joint each belongs to. */
function posed(look, p) {
  if (OLD) return posedOld(look, p);
  const m = model(look), turns = rig.spread(p.turns, p.feet, p.hands, p.twist), world = {}, { nodes, skins } = m.j;
  const walk = (i, parent) => { const n = nodes[i], [x, y, z] = n.translation; const l = mul(move(x, y - (n.name === "hips" ? p.drop : 0), z), turns[n.name] ? turn(turns[n.name]) : move(0, 0, 0)); world[i] = parent ? mul(parent, l) : l; for (const c of n.children ?? []) walk(c, world[i]); };
  walk(skins[0].skeleton, null);
  const M = skins[0].joints.map((n, k) => mul(world[n], [...m.ibm.subarray(k * 16, k * 16 + 16)])), v = new Float32Array(m.pos.length), who = new Uint8Array(m.pos.length / 3);
  for (let i = 0; i < who.length; i++) {
    let best = -1;
    for (let k = 0; k < 4; k++) { const w = m.we[i * 4 + k] / 255, q = M[m.jo[i * 4 + k]]; if (m.we[i * 4 + k] > best) { best = m.we[i * 4 + k]; who[i] = m.jo[i * 4 + k]; } if (w) for (let r = 0; r < 3; r++) v[i * 3 + r] += w * (q[r] * m.pos[i * 3] + q[4 + r] * m.pos[i * 3 + 1] + q[8 + r] * m.pos[i * 3 + 2] + q[12 + r]); }
  }
  return { v, who, idx: m.idx, names: skins[0].joints.map((n) => nodes[n].name) };
}
/** The same for the old avatar: rigid parts on 11 joints. */
function posedOld(look, p) {
  const root = build.buildAvatar(look), names = rig.JOINT_NAMES, v = [], who = [], idx = [];
  root.traverse((o) => { if (names.includes(o.name)) { o.matrixAutoUpdate = false; const q = o.position; o.matrix.fromArray(mul(move(q.x, q.y - (o.name === "hips" ? p.drop : 0), q.z), p.turns[o.name] ? turn(p.turns[o.name]) : move(0, 0, 0))); } });
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld), a = g.attributes.position, b = v.length / 3; v.push(...a.array); const j = names.indexOf(o.parent.name); for (let i = 0; i < a.count; i++) who.push(j); for (const i of g.index?.array ?? [...Array(a.count).keys()]) idx.push(b + i); });
  return { v: new Float32Array(v), who: new Uint8Array(who), idx: new Uint16Array(idx), names };
}
const list = []; let count = 0;
/** Writes one pilot placed in a playne: `at` = feet, facing degrees right of the nose, size. */
function put(info, look, p, at, facing, k) {
  const b = posed(look, p), c = Math.cos((facing * Math.PI) / 180), s = Math.sin((facing * Math.PI) / 180), f = `${count++}`;
  for (let i = 0; i < b.v.length; i += 3) { const [x, y, z] = [b.v[i] * k, b.v[i + 1] * k, b.v[i + 2] * k]; b.v[i] = at[0] + x * c - z * s; b.v[i + 1] = at[1] + y; b.v[i + 2] = at[2] + x * s + z * c; }
  writeFileSync(`${out}/${f}.v`, b.v); writeFileSync(`${out}/${f}.i`, b.idx); writeFileSync(`${out}/${f}.w`, b.who);
  list.push({ ...info, file: f, joints: b.names });
}
const L = (o) => ({ ...DEFAULT_LOOK, ...o });
if (what === "seats") {
  for (const [id, r] of Object.entries(RIGS)) {
    if (!r.seat || (only.length && !only.includes(id))) continue;
    const seats = r.cabin?.seats?.length ? r.cabin.seats : [cabin.pilotSeatOf(r.seat)];
    seats.forEach((s, n) => {
      for (const [who, look] of [["cap", L({})], ["tall beanie", L({ build: "tall", hat: "beanie", hairStyle: "long", jacket: false })], ["small", L({ build: "small", hat: "none", hairStyle: "spiky" })]]) {
        const k0 = bodySize(look.build).scale, seat = s.kind === "pilot" ? r.seat : s, k = k0 * cabin.seatFit(seat, k0, look.hat);
        put({ id, hip: seat.hip, seat: n, kind: s.kind, who, fit: k / k0 }, look, cabin.seatPose(seat, k0, s.kind === "pilot" ? r.seat : undefined, 0, look.hat), cabin.seatRoot(seat.hip, k), s.facing ?? 0, k);
      }
    });
  }
} else if (what === "climb") {
  // Getting out through a car-style door (walker.ts: pathKeys, updateMove), from the seat to the ground.
  for (const id of only) {
    const r = RIGS[id], s = r.seat, door = r.cabin.door, path = process.env.CLIMB ? JSON.parse(process.env.CLIMB) : door.path;
    for (const [who, look] of [["cap", L({})], ["small", L({ build: "small", hat: "none" })]]) {
      const k0 = bodySize(look.build).scale, fit = cabin.seatFit(s, k0, look.hat), sat = cabin.seatPose(s, k0, s, 0, look.hat);
      const keys = [{ p: cabin.seatRoot(s.hip, k0 * fit), sit: 1 }, ...path.map((q) => ({ p: q.slice(0, 3), sit: q[3] })).reverse()];
      for (let i = 0; i + 1 < keys.length; i++) for (let f = 0; f < 0.99; f += 0.2) {
        const a = keys[i], b = keys[i + 1], at = a.p.map((x, n) => x + (b.p[n] - x) * f), sit = a.sit + (b.sit - a.sit) * f;
        put({ id, hip: s.hip, seat: `${i}+${f.toFixed(1)}`, kind: "climb", who, fit: 1, open: door.parts }, look, pose.blendPose(pose.standPose({ speed: sit < 0.95 ? 1 : 0, phase: (i + f) * 2.5, airborne: false }), sat, sit), at, sit === 0 ? -90 : -90 + 90 * sit, k0 * (1 + (fit - 1) * sit));
      }
    }
  }
} else if (what === "walk") {
  await (await import("./walk.mjs")).walkAll({ load, RIGS, only, put, L, bodySize, cabin });
} else {
  for (const hat of ["none", "pilotCap", "headset", "helmet", "baseball", "beanie"]) for (const hairStyle of ["short", "spiky", "curly", "long", "bun"]) put({ hat, hairStyle, lean: 0 }, L({ hat, hairStyle }), pose.standPose({ speed: 0, phase: 0, airborne: false }), [0, 0, 0], 0, 1);
  for (let a = 0; a <= 80; a += 10) { const t = (a * Math.PI) / 180, p = pose.standPose({ speed: 0, phase: 0, airborne: false }); p.turns.torso = [t, 0]; p.turns.head = [-0.7 * t, 0]; put({ hat: "pilotCap", lean: a }, L({}), p, [0, 0, 0], 0, 1); }
}
writeFileSync(`${out}/list.json`, JSON.stringify(list));
console.log(`${list.length} poses in ${out}`);
await server.close();
