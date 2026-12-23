// Walks the pilot through a playne with the game's own walker (src/avatar/walker.ts), for pose.mjs:
// up the steps (or ramp), to every seat, sitting down and getting up, to the back, and out again.
// Each moment is written with `put`; places the walker couldn't get to are printed.
const SPARSE = +(process.env.SPARSE ?? 1), DT = 1 / 60, GRID = 0.02;
const SIZES = [["cap", {}], ["tall beanie", { build: "tall", hat: "beanie", hairStyle: "long", jacket: false }], ["small", { build: "small", hat: "none", hairStyle: "spiky" }]];

export async function walkAll({ load, RIGS, only, put, L, bodySize, cabin }) {
  const { Walker } = await load("/src/avatar/walker.ts");
  for (const [id, r] of Object.entries(RIGS)) {
    const cab = r.cabin;
    if (!cab || (only.length && !only.includes(id))) continue;
    if (!cab.floors?.length) { climbAll({ Walker, id, r, put, L, bodySize, cabin }); continue; }
    for (const [who, l] of SIZES) {
      const look = L(l), k0 = bodySize(look.build).scale, problems = [];
      const zs = cab.floors.flatMap((f) => [f[2], f[3]]);
      const playne = { lat: 0, lon: 0, alt: 0, heading: 0, zMin: Math.min(...zs) - 2, zMax: Math.max(...zs) + 2, radius: 0.2, door: { x: 1, z: 0 } };
      const link = { frame: () => null, cabin: cab, seat: r.seat, door: () => 1, doorTarget: () => 1, flying: () => false };
      const w = new Walker({ engine: { camera: {} } }, look, { lat: 0, lon: 0, h: 0, heading: 0 }, () => 0, playne, undefined, link);
      let p = null, step = "", since = 1, was = null, t = 0;
      w.show = (q) => (p = q);
      const snap = (force) => {
        const at = [...w.local], d = was ? Math.hypot(at[0] - was[0], at[1] - was[1], at[2] - was[2]) : 1;
        if (!force && d < SPARSE * 0.07 && since < SPARSE * 9) return void since++;
        since = 0; was = at;
        let k = k0;
        if (w.where === "seat") k *= cabin.seatFit(w.seat, k0, look.hat);
        const g = w.where === "seat" ? null : w.fig;
        if (!g && w.where === "move" && w.seat) k *= 1 + (cabin.seatFit(w.seat, k0, look.hat) - 1) * w.moveSit;
        if (g) k = g.scale;
        put({ id, hip: [at[0], at[1] + 0.9, at[2]], seat: step, kind: "walk", where: w.where, who, t: +t.toFixed(2), at: at.map((v) => +v.toFixed(3)), yaw: Math.round(w.heading), duck: +w.duck.toFixed(2), fit: 1, open: cab.door.parts }, look, p, g ? g.root : at, g ? g.yaw : w.heading + (w.where === "cabin" ? w.crab * 75 : 0), k);
      };
      const tick = (input = { fwd: 0, side: 0, run: false, jump: false }) => { w.update(DT, input); t += DT; };
      // The places you can stand, as a grid, joined where the walker would let you step.
      const key = (i, j) => `${i},${j}`, spot = new Map();
      const ends = cab.stairs ? cab.stairs.steps.at(-1).x[1] + 0.2 : 1;
      const z0 = Math.min(...zs, cab.ramp ? cab.ramp.foot[0] - 0.2 : 99), z1 = Math.max(...zs);
      for (let i = Math.floor(-1 / GRID); i <= (ends + 0.1) / GRID; i++) for (let j = Math.floor(z0 / GRID); j <= z1 / GRID; j++) { const f = w.floorAt(i * GRID, j * GRID); if (f) spot.set(key(i, j), { i, j, f }); }
      const near = (x, z) => { let b = null, bd = 0.2; for (const s of spot.values()) { const d = Math.hypot(s.i * GRID - x, s.j * GRID - z); if (d < bd) { bd = d; b = s; } } return b; };
      const path = (from, to) => {
        const a = near(from[0], from[1]), b = near(to[0], to[1]);
        if (!a || !b) return null;
        // Away from the edges where there's room, as a person walks.
        const edge = (s) => { let n = 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const m of [1, 3]) if (!spot.has(key(s.i + u * m, s.j + v * m))) n += (4 - m) / 2; return n; };
        const cost = new Map([[a, 0]]), prev = new Map(), open = new Set([a]);
        while (open.size) {
          let c = null; for (const s of open) if (!c || cost.get(s) < cost.get(c)) c = s;
          open.delete(c); if (c === b) break;
          for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const s = spot.get(key(c.i + u, c.j + v));
            if (!s || Math.abs(s.f.y - c.f.y) > 0.4 || (u && v && (!spot.has(key(c.i + u, c.j)) || !spot.has(key(c.i, c.j + v))))) continue;
            const n = cost.get(c) + Math.hypot(u, v) * (1 + edge(s) * 0.4);
            if (n < (cost.get(s) ?? 1e9)) { cost.set(s, n); prev.set(s, c); open.add(s); }
          }
        }
        if (!cost.has(b)) return null;
        const out = [to]; for (let s = b; s && s !== a; s = prev.get(s)) out.push([s.i * GRID, s.j * GRID]);
        return out.reverse();
      };
      const turnTo = (yaw) => { for (let n = 0; n < 90; n++) { const d = ((yaw - w.yaw + 540) % 360) - 180; if (Math.abs(d) < 3) break; w.addLook(Math.max(-6, Math.min(6, d)), 0); tick(); snap(); } };
      const go = (to, name, tol = 0.06) => {
        step = name;
        const way = path([w.local[0], w.local[2]], to);
        if (!way) return void problems.push(`no way to ${name}`);
        for (let n = 0, i = 0; n < 60 * 60; n++) {
          // Look a little way ahead along the path.
          while (i < way.length - 1 && Math.hypot(way[i][0] - w.local[0], way[i][1] - w.local[2]) < 0.16) i++;
          const dx = way[i][0] - w.local[0], dz = way[i][1] - w.local[2], d = Math.hypot(dx, dz);
          if (i === way.length - 1 && d < tol) return true;
          const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI, off = ((yaw - w.yaw + 540) % 360) - 180;
          w.addLook(Math.max(-5, Math.min(5, off)), 0);
          const a = (off * Math.PI) / 180; // walking the way you mean to go while the head turns
          const m = i === way.length - 1 ? Math.min(1, Math.max(0.25, d * 4)) : 1;
          tick({ fwd: Math.cos(a) * m, side: Math.sin(a) * m, run: false, jump: false }); snap();
          if (w.where === "ground") return to[2] === "out" ? true : void problems.push(`fell out on the way to ${name}`);
        }
        problems.push(`stuck on the way to ${name} at ${w.local.map((v) => v.toFixed(2))}`);
        return false;
      };
      const settle = (n) => { for (let i = 0; i < n; i++) { tick(); snap(); } };
      // In: from the foot of the steps or ramp.
      const st = cab.stairs, foot = st ? [st.steps.at(-1).x[1] + 0.15, (st.z[0] + st.z[1]) / 2] : [0, cab.ramp.foot[0] - 0.1];
      const top = st ? cab.door.inside : [0, cab.ramp.top[0] + 0.4];
      w.enterCabin([foot[0], w.floorAt(foot[0], foot[1])?.y ?? 0, foot[1]], st ? 90 : 0);
      w.local[1] = 0; tick(); go(top, st ? "steps up" : "ramp up", 0.1);
      const seats = cab.seats.map((s, n) => ({ s, n })).filter((q) => q.s.stand).sort((a, b) => b.s.stand[1] - a.s.stand[1]);
      const some = process.env.STEPS ? [] : id === "ch47" ? seats.filter((q) => q.s.kind !== "pax" || q.n % 6 === 0) : process.env.QUICK ? seats.filter((q) => q.s.kind !== "pax") : seats; // (QUICK=1: only the pilots' seats)
      for (const { s, n } of some) {
        if (!go(s.stand, `aisle to seat ${n} ${s.kind}`)) continue;
        step = `sitting in seat ${n} ${s.kind}`;
        if (Math.abs(s.hip[0]) > 0.2) turnTo((Math.atan2(-(s.hip[0] - w.local[0]), s.hip[2] - w.local[2]) * 180) / Math.PI);
        const label = w.actionLabel(), got = w.nearSeat();
        if (got !== s) problems.push(`seat ${n}: the button offers ${label} (seat ${got ? cab.seats.indexOf(got) : "none"})`);
        if (got !== s) continue;
        w.act();
        for (let i = 0; i < 200 && w.where === "move"; i++) { tick(); snap(); }
        if (w.where !== "seat") { problems.push(`seat ${n}: didn't sit`); continue; }
        step = `getting up from seat ${n} ${s.kind}`;
        w.standUp();
        for (let i = 0; i < 200 && w.where === "move"; i++) { tick(); snap(); }
        settle(10); w.takeEvent();
      }
      if (process.env.STEPS) { go(st ? [ends + 0.1, foot[1], "out"] : [0, cab.ramp.foot[0] - 0.3, "out"], st ? "steps down" : "ramp down", 0.02); for (const q of problems) console.log(`${id} ${who}: ${q}`); continue; } // (STEPS=1: only in and out again)
      if (process.env.QUICK) { for (const q of problems) console.log(`${id} ${who}: ${q}`); continue; }
      const back = Math.min(...cab.floors.map((f) => f[2]));
      if (process.env.JUMP) { step = "hop in the cabin"; for (let f = 0; f < 60; f++) { tick({ fwd: 0, side: 0, run: false, jump: f === 5 }); if (f % 3 === 0) snap(true); } }
      const rear = cab.floors.find((f) => f[2] === back); go([(rear[0] + rear[1]) / 2, back + 0.05], "aisle to the back"); turnTo(0);
      go(top, "aisle to the door", 0.1);
      go(st ? [ends + 0.1, foot[1], "out"] : [0, cab.ramp.foot[0] - 0.3, "out"], st ? "steps down" : "ramp down", 0.02);
      // Hugging the sides of every floor area, looking each way.
      for (const f of cab.floors) for (let z = f[2] + 0.02; z <= f[3]; z += 0.35) for (const x of [f[0] + 0.01, f[1] - 0.01]) {
        const fl = w.floorAt(x, z); if (!fl || Math.abs(fl.y - f[4]) > 0.02) continue;
        step = "pressed against the side";
        for (const yaw of [0, x > 0 ? 270 : 90, 180]) { w.enterCabin([x, fl.y, z], yaw); w.crab = 0; for (let n = 0; n < 30; n++) tick(); snap(true); }
      }
      console.log(`${id} (${who}): ${problems.length ? problems.join("; ") : "reached every place"}`);
    }
  }
}

/** A car-style door or a ladder: into the seat and out again (and a friend into every other seat). */
function climbAll({ Walker, id, r, put, L, bodySize, cabin }) {
  for (const [who, l] of SIZES) for (let n = 0; n < r.cabin.seats.length; n++) {
    const look = L(l), k0 = bodySize(look.build).scale, guest = r.cabin.seats[n].kind !== "pilot", cab = guest && r.guestDoor ? { ...r.cabin, door: r.guestDoor } : r.cabin, out = cab.door.outside;
    const playne = { lat: 0, lon: 0, alt: 0, heading: 0, zMin: -3, zMax: 3, radius: 0.3, door: { x: out[0], z: out[1] } };
    const link = { frame: () => null, cabin: cab, seat: r.seat, door: () => 1, doorTarget: () => 1, flying: () => false, guest, taken: () => cab.seats.map((_, i) => i).filter((i) => i !== n) };
    const w = new Walker({ engine: { camera: {} } }, look, { lat: 0, lon: 0, h: 0, heading: out[0] < 0 ? 270 : 90 }, () => 0, playne, undefined, link);
    const ll = w.fromPlayne(out[0], out[1]); w.lat = ll.lat; w.lon = ll.lon;
    let p = null, t = 0, i = 0;
    w.show = (q) => (p = q);
    const still = { fwd: 0, side: 0, run: false, jump: false };
    const run = (step) => { for (let f = 0; f < 600 && w.where === "move"; f++) { w.update(DT, still); t += DT; if (w.where === "move" && i++ % 5 === 0) { const g = w.fig; put({ id, hip: cab.seats[n].hip, seat: `${step} seat ${n}`, kind: "walk", where: w.where, who, t: +t.toFixed(2), at: w.local.map((v) => +v.toFixed(3)), yaw: Math.round(w.heading), duck: 0, fit: 1, open: [...r.cabin.door.parts, ...(r.guestDoor?.parts ?? [])] }, look, p, g ? g.root : w.local, g ? g.yaw : w.heading, g ? g.scale : k0); } } };
    if (n === 0 && process.env.JUMP) for (const [name, fwd] of [["on the spot", 0], ["at a run", 1]]) {
      const go = { fwd, side: 0, run: !!fwd, jump: false };
      for (let f = 0; f < 50; f++) w.update(DT, go);
      for (let f = 0; f < 75; f++) { w.update(DT, { ...go, jump: f === 5 }); if (f % 3 === 0) put({ id, hip: [0, 1, 0], seat: `jump ${name}`, kind: "walk", where: w.where, who, t: +(f * DT).toFixed(2), at: [0, w.h, 0], yaw: 0, duck: 0, fit: 1 }, look, p, [0, w.h, fwd ? f * DT * 3 - 1.8 : 0], 0, k0); }
      const l2 = w.fromPlayne(out[0], out[1]); w.lat = l2.lat; w.lon = l2.lon; w.vel = { e: 0, n: 0 };
    }
    w.update(DT, still); const label = w.actionLabel(); w.act(); run("climbing in, "); const ok = w.where === "seat";
    w.climbOut(); run("climbing out, ");
    console.log(`${id} (${who}) seat ${n}: ${label}, ${ok ? "in" : "NOT IN"}, ${w.where === "ground" ? "out" : "NOT OUT"}`);
  }
}
