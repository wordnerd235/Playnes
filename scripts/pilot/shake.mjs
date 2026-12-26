// Does the pilot (or the camera) shake while walking about a cabin? The game's own walker, driven like a player does (stick
// held, looking round, third person), and how often each part jerks to and fro within a few frames.
//   node scripts/pilot/shake.mjs [playne ids...]        SHOW=20: the worst places; TRACE="up the" WHO=tall: every moment of one part
process.env.PLAYNES_TEST = "3"; process.env.PLAYNES_ENGINE = "three";
import { createServer } from "vite";
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error" });
const load = (f) => server.ssrLoadModule(f);
const [{ Walker }, { DEFAULT_LOOK }, { RIGS }, { JOINTS }, { Matrix4 }] = await Promise.all(["/src/avatar/walker.ts", "/src/avatar/look.ts", "/src/data/rigs.ts", "/src/next/rig.ts", "cesium"].map((f) => f === "cesium" ? import("cesium") : load(f)));
const only = process.argv.slice(2), DT = 1 / 60;
const LOOKS = [["cap", {}], ["tall", { build: "tall", hat: "beanie" }], ["small", { build: "small", hat: "none" }]];
/** Where the head, hands and feet are, from the drawn pose. */
const rot = ([x0, y, z0], [a, b, c = 0]) => { const x = x0 * Math.cos(c) + z0 * Math.sin(c), z = z0 * Math.cos(c) - x0 * Math.sin(c), y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a); return [x * Math.cos(b) - y1 * Math.sin(b), x * Math.sin(b) + y1 * Math.cos(b), z1]; };
const add = (a, b) => a.map((v, i) => v + b[i]);
function points(g, { turns, twist }) {
  const t = (j) => (/^arm/.test(j) && twist ? [...(turns[j] ?? [0, 0]), twist[j === "armL" ? 0 : 1]] : turns[j] ?? [0, 0]), out = {}, hips = JOINTS.hips, torso = add(hips, JOINTS.torso);
  out.hips = hips; out.head = add(torso, rot(add(JOINTS.head, [0, 0.1, 0]), t("torso")));
  for (const s of ["L", "R"]) {
    out["hand" + s] = add(torso, rot(add(JOINTS["arm" + s], rot(add(JOINTS["fore" + s], rot([0, -0.32, 0], t("fore" + s))), t("arm" + s))), t("torso")));
    out["foot" + s] = add(hips, add(JOINTS["leg" + s], rot(add(JOINTS["shin" + s], rot([0, -0.42, 0], t("shin" + s))), t("leg" + s))));
  }
  const c = Math.cos((g.yaw * Math.PI) / 180), n = Math.sin((g.yaw * Math.PI) / 180);
  for (const k in out) { const [x, y, z] = out[k].map((v) => v * g.scale); out[k] = [g.root[0] + x * c - z * n, g.root[1] + y, g.root[2] + x * n + z * c]; }
  return out;
}
let total = 0;
for (const [id, r] of Object.entries(RIGS)) {
  const cab = r.cabin;
  if (!cab?.stairs || !cab.floors?.length || (only.length && !only.includes(id))) continue;
  const sum = {}, places = [];
  for (const [who, l] of LOOKS) for (const view of ["third", "first"]) {
    const cam = { near: 0.05, fov: 1, setView(e, d) { this.e = [e.y, e.z, e.x]; this.d = [d.y, d.z, d.x]; } };
    const link = { frame: () => Matrix4.clone(Matrix4.IDENTITY), cabin: cab, seat: r.seat, door: () => 1, doorTarget: () => 1, flying: () => true };
    const w = new Walker({ engine: { camera: cam } }, { ...DEFAULT_LOOK, ...l }, { lat: 0, lon: 0, h: 0, heading: 0 }, () => 0, { lat: 0, lon: 0, alt: 0, heading: 0, zMin: -20, zMax: 20, radius: 0.2, door: { x: 2, z: 0 } }, undefined, link);
    let pose = null; w.show = (p) => (pose = p); w.view = view;
    const st = cab.stairs, z = (st.z[0] + st.z[1]) / 2, foot = st.steps.at(-1).x[1] + 0.2, log = [];
    let what = "";
    const run = (name, secs, inp, spin = 0) => { what = name; for (let i = 0; i < secs * 60; i++) { if (spin) w.addLook(spin * DT, 0); w.update(DT, { fwd: 0, side: 0, run: false, jump: false, ...inp }); if (!w.fig || w.where !== "cabin") continue; const p = points(w.fig, pose); p.camera = cam.e; p.view = cam.d && cam.d.map((v) => v * 1.5); log.push({ p, what, at: [...w.local], yaw: w.fig.yaw, duck: w.duck }); if (process.env.TRACE && what.startsWith(process.env.TRACE) && who === (process.env.WHO ?? "cap") && view === "third") { const fl = w.floorAt(w.local[0], w.local[2]); console.log(what, i, "at", w.local.map((v) => v.toFixed(3)).join(), "tight", fl?.tight, "st", !!fl?.stairs, "yaw", w.fig.yaw.toFixed(0), "hd", w.heading.toFixed(0), "duck", w.duck.toFixed(3), "hips", w.fig.root.map((v) => v.toFixed(3)).join(), "torso", pose.turns.torso.map((v) => v.toFixed(2)).join(), "handL", p.handL.map((v) => v.toFixed(3)).join(), "footL", p.footL.map((v) => v.toFixed(3)).join(), "footR", p.footR.map((v) => v.toFixed(3)).join()); } } };
    w.enterCabin([foot, 0, z], 90); w.local[1] = 0;
    run("up the steps", 6, { fwd: 1 }); run("stand in the doorway", 1.5, {});
    for (const [n, i] of [["left", { side: -1 }], ["right", { side: 1 }], ["forward", { fwd: 1 }], ["back", { fwd: -1 }], ["slantwise", { fwd: 0.7, side: 0.7 }]]) { w.enterCabin([...cab.door.inside.slice(0, 1), w.floorAt(cab.door.inside[0], cab.door.inside[1])?.y ?? st.sill[1], cab.door.inside[1]], 90); run(`doorway: stick ${n}`, 2, i); run(`doorway: stick ${n}, let go`, 0.7, {}); }
    w.enterCabin([cab.door.inside[0], st.sill[1], cab.door.inside[1]], 180); run("turning round in the doorway", 4, {}, 90); run("walking and turning by the door", 5, { fwd: 0.5 }, 70);
    w.enterCabin([cab.door.inside[0], st.sill[1], cab.door.inside[1]], 180); run("down the aisle", 6, { fwd: 1 }); run("back up the aisle", 6, { fwd: -1 });
    w.enterCabin([cab.door.inside[0], st.sill[1], cab.door.inside[1]], 270); run("down the steps", 5, { fwd: 1 });
    // A shake: moving one way and back again within 0.1 s, by more than 4 mm (a step's own swing takes longer).
    for (let i = 6; i < log.length; i++) {
      if (log[i].what !== log[i - 6].what) continue;
      for (const k in log[i].p) {
        if (!log[i].p[k]) continue;
        let worst = 0;
        for (const c of [0, 1, 2]) { const v = [0, 1, 2, 3, 4, 5, 6].map((n) => log[i - 6 + n].p[k][c]), ln = v.map((a, n) => a - (v[0] + ((v[6] - v[0]) * n) / 6)); let turns = 0, was = 0; for (let n = 1; n < 7; n++) { const d = v[n] - v[n - 1]; if (Math.abs(d) > 0.002) { const g = Math.sign(d); if (was && g !== was) turns++; was = g; } } if (turns >= 2) worst = Math.max(worst, Math.max(...ln) - Math.min(...ln)); }
        // ...or a jump: 3 cm more in one frame than in the one before (head, hips) - 6 for hands and feet.
        const a = log[i - 2].p[k], b = log[i - 1].p[k], q = log[i].p[k], jerk = Math.hypot(...[0, 1, 2].map((c) => q[c] - 2 * b[c] + a[c])), lim = /hand|foot/.test(k) ? 0.05 : 0.025;
        const kind = worst > 0.004 ? "shake" : jerk > lim ? "jump" : null;
        if (!kind) continue;
        const name = `${kind} ${k.replace(/[LR]$/, "")}`; (sum[name] ??= { n: 0, most: 0 }).n++; const size = kind === "shake" ? worst : jerk; sum[name].most = Math.max(sum[name].most, size); total++;
        places.push({ name, size, who, view, what: log[i].what, at: log[i].at.map((v) => +v.toFixed(3)), yaw: Math.round(log[i].yaw), hist: process.env.HIST && [6, 5, 4, 3, 2, 1, 0].map((n) => log[i - n].p[k].map((v) => (v * 100).toFixed(1)).join()).join(" ") });
      }
    }
  }
  console.log(`${id}: ${Object.entries(sum).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k} ${v.n} (${(v.most * 100).toFixed(1)} cm)`).join(", ") || "steady"}`);
  if (process.env.SHOW) { const by = new Map(); for (const p of places) { const k = `${p.what} | ${p.name} | ${p.view}`; const q = by.get(k) ?? { n: 0, size: 0 }; q.n++; if (p.size > q.size) Object.assign(q, { size: p.size, who: p.who, at: p.at, yaw: p.yaw, hist: p.hist }); by.set(k, q); } for (const [k, q] of [...by].sort((a, b) => b[1].n - a[1].n).slice(0, +process.env.SHOW > 1 ? +process.env.SHOW : 20)) console.log(`   ${k} | ${q.n} | ${(q.size * 100).toFixed(1)} cm | ${q.who} at ${q.at} yaw ${q.yaw}${q.hist ? ` ${q.hist}` : ""}`); }
}
console.log(`TOTAL ${total}`);
await server.close(); process.exit(0);
