// Test3: builds a business jet's cockpit from its description in cockpits.mjs: the panel shaped to the hull, screens,
// the centre stack and its levers, yokes or side-sticks, consoles, the ceiling panel. cockpit_paint.py paints it.
import { COCKPITS } from "./cockpits.mjs";
import { inPlace } from "./atlas.mjs";

/** The moving horizon's window in a pilot's screen: middle and half size, in parts of the screen (from its top left). */
const WINDOW = { full: [0.5, 0.44, 0.25, 0.27], left: [0.68, 0.44, 0.17, 0.27], right: [0.3, 0.44, 0.16, 0.27], engines: [0.36, 0.44, 0.19, 0.27], tall: [0.5, 0.27, 0.27, 0.17] };

export function buildCockpit(kit) {
  const { THREE, V, C, T, RZ, lerp, clamp, MAT, XMAT, part, cylinderBetween, inPut, laid, pad, soft, at, add, nodes, halfW, FUS, S, CK, FY, PZ, CX, LIN, INSIDE, IN, IN_SPOTS, spot, rig, D, id, cCock, flatAt, crossSection, zCap } = kit;
  const K = COCKPITS[id], cOne = C("#ffffff"), DEG = Math.PI / 180;
  const plain = (n) => { const uv = spot(IN, IN_SPOTS, n); return () => [uv, uv, uv]; };
  const body = (geo, colour, sp = "dark", mat = MAT.dark) => add("body", part(geo, mat, C(colour), { ...INSIDE, spot: sp }));
  const wallX = (z, y) => halfW(z, y) - LIN + 0.012;

  // ---- the panel: as wide as the hull at every height, its top edge following the hood
  const Wt = wallX(PZ, FY + K.top.y - K.top.drop * 0.6);
  const topAt = (x) => {
    const a = Math.min(1, Math.abs(x) / Wt), t = K.top, step = 1 - clamp((Math.abs(x) - t.hw) / 0.08, 0, 1), e = step * step * (3 - 2 * step);
    return FY + t.y + (t.hump ?? 0) * e - t.drop * (t.arch ? a ** 2.4 : clamp((Math.abs(x) - t.hw) / Math.max(0.05, Wt - t.hw), 0, 1) ** 1.5);
  };
  const y0 = FY + K.bottom, ph = K.top.y + (K.top.hump ?? 0) - K.bottom + 0.004, wide = Math.max(...[0, 0.1, 0.2, 0.3, 0.4].map((d) => wallX(PZ, y0 + d)));
  const k = Math.min(IN.panel.w / (2 * wide), IN.panel.h / ph), PW = IN.panel.w / k, PHH = IN.panel.h / k;
  const face = (holes, z) => {
    const s = new THREE.Shape(), pts = [], n = 30;
    for (let i = 0; i <= n; i++) { const x = lerp(Wt, -Wt, i / n); pts.push([x, topAt(x) - 0.014]); }
    const side = [0.85, 0.7, 0.5, 0.3, 0.12, 0].map((t) => lerp(y0, topAt(Wt) - 0.014, t)), foot = wallX(PZ, y0);
    for (const y of side) pts.push([-(y > y0 + 0.02 ? wallX(PZ, y) : foot), y]);
    for (const y of side.slice().reverse()) pts.push([y > y0 + 0.02 ? wallX(PZ, y) : foot, y]);
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    for (const h of holes) s.holes.push(h);
    return new THREE.ShapeGeometry(s).applyMatrix4(T(0, 0, z));
  };
  const hole = (x, y, w, h) => new THREE.Path([V2(x - w, y - h), V2(x - w, y + h), V2(x + w, y + h), V2(x + w, y - h)]);
  function V2(x, y) { return new THREE.Vector2(x, y); }
  const W = WINDOW[K.tall ? "tall" : K.inset ?? "full"];
  const winOf = ([, x, y, w, h]) => ({ x: x + (0.5 - W[0]) * w, y: FY + y + (0.5 - W[1]) * h, wx: W[2] * w, wy: W[3] * h });
  const pfds = K.screens.filter((s) => s[0] === "pfd");
  inPut(face(pfds.map((s) => { const w = winOf(s); return hole(w.x, w.y, w.wx + 0.002, w.wy + 0.002); }), PZ), cOne, (q) => q.map((p) => inPlace(IN, IN.panel, 0.5 - p.x / PW, 1 - (p.y - y0) / PHH)), null, { mat: MAT.dark });
  body(face([], PZ + 0.05), "#0c0d0e");
  // Its lower edge, padded.
  body(pad(2 * wallX(PZ, y0) - 0.01, 0.022, 0.06, T(0, y0 - 0.002, PZ + 0.024), 0.01), K.base);

  const D0 = PZ - 0.004;
  /** A screen: `m` puts it in place (its own x to the captain's side, y up, facing back). */
  const screen = (place, w, h, m, win) => {
    const s = new THREE.Shape([V2(-w / 2, -h / 2), V2(w / 2, -h / 2), V2(w / 2, h / 2), V2(-w / 2, h / 2)]);
    if (win) s.holes.push(hole((0.5 - W[0]) * w, (0.5 - W[1]) * h, win.wx, win.wy));
    inPut(new THREE.ShapeGeometry(s), cOne, (q) => q.map((p) => inPlace(IN, place, 0.5 - p.x / w, 0.5 - p.y / h)), m, { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
  };
  // (Upright screens use a narrower part of their place on the picture, so that nothing on them is squeezed.)
  const tallPlace = (n) => (K.tall && IN[n].h === 344 ? { ...IN[n], w: Math.round((344 * K.screens[0][3]) / K.screens[0][4]) } : IN[n]);
  let balls = 0;
  for (const s of K.screens) {
    const [kind, x, y, w, h] = s;
    if (kind !== "pfd") { screen(tallPlace(kind), w, h, T(x, FY + y, D0)); continue; }
    const q = winOf(s), R0 = Math.hypot(q.wx, q.wy) + 0.012;
    screen(tallPlace("pfd"), w, h, T(x, FY + y, D0), q);
    // A real moving horizon behind a window in the panel.
    const ball = laid(new THREE.CircleGeometry(R0, 36), cOne, (t) => t.map((p) => inPlace(IN, IN.ball, 0.5 - p.x / (2 * R0), 0.5 - p.y / (2 * R0))), { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
    nodes[balls++ ? "attBall2" : "attBall"] = { parts: [ball], translation: [q.x, q.y, PZ + 0.012] };
    const mark = (a, b, dx, dy, c, rz = 0) => add("body", part(new THREE.BoxGeometry(a, b, 0.001).applyMatrix4(RZ(rz)).applyMatrix4(T(q.x + dx, q.y + dy, D0 - 0.001)), XMAT.display, C(c), { noAO: true, noOcclude: true }));
    const u = q.wx / 0.075;
    for (const sx of [-1, 1]) { mark(0.034 * u, 0.004, sx * 0.018 * u, -0.007, "#ffd21f", sx * 0.42); mark(0.016 * u, 0.0035, sx * 0.056 * u, 0, "#ffd21f"); }
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const t = a * DEG, rr = Math.min(q.wy, q.wx) * 0.9; mark(0.0014, a % 30 ? 0.005 : 0.009, Math.sin(t) * rr, Math.cos(t) * rr, "#ffffff", -t); }
  }
  for (const [kind, x, y, w, h] of K.small ?? []) screen(IN[kind], w, h, T(x, FY + y, D0 - 0.001));

  // ---- knobs you can see stand up off the panels
  const back = new THREE.Matrix4().makeRotationX(-Math.PI / 2); // (a cylinder's axis, y, to the back)
  const stand = (m, r, c = "#1a1c1f", h = 0.014) => { body(new THREE.CylinderGeometry(r * 0.86, r, h, 10).translate(0, h / 2, 0).applyMatrix4(m), c); body(new THREE.BoxGeometry(r * 0.24, 0.0015, r * 1.5).translate(0, h, 0).applyMatrix4(m), "#e6e8ea", "gloss"); };
  for (const q of K.panel) if (q.t === "knob" && q.up && q.r > 0.0065) stand(T(q.x, FY + q.y, PZ).multiply(back), q.r);
  // The landing gear lever: a little wheel on an arm, down.
  {
    const [x, y] = K.gear, yy = FY + y;
    body(cylinderBetween(V(x, yy + 0.004, PZ), V(x, yy - 0.012, PZ - 0.045), 0.0045, 6), "#c9cdd1", "metal", MAT.metal);
    body(new THREE.CylinderGeometry(0.0125, 0.0125, 0.013, 16).applyMatrix4(RZ(Math.PI / 2)).applyMatrix4(T(x, yy - 0.013, PZ - 0.048)), "#f0f0ec", "gloss");
  }
  for (const q of K.panel) if (q.t === "handle") body(pad(0.03, 0.012, 0.03, T(q.x, FY + q.y, PZ - 0.024), 0.005), q.colour, "gloss");

  // ---- the hood over it, padded, with the raised box or the curve that playne has; and on forward under the glass
  // to the front of the cockpit, wall to wall, so that nothing in the nose (the folded nose wheel) shows.
  const FRONT = FY + 0.94, zH = PZ + 0.24;
  /** Height of that shelf: u across (-1 to 1), z forward. */
  const shelf = (u, z) => Math.min(lerp(Math.min(topAt(u * Wt), FRONT), FY + 0.9, clamp((z - zH) / 0.5, 0, 1)), FUS(z)[1] - 0.06);
  const shelfW = (z) => { let w = wallX(z, shelf(0.9, z)); for (let n = 0; n < 3; n++) w = Math.min(w, wallX(z, shelf(1, z))); return w; };
  {
    const prof = [[-0.044, -0.024], [-0.055, -0.008], [-0.052, 0.012], [-0.034, 0.024], [0, 0.028], [0.12, 0.02], [0.24, 0], [0.24, -0.03]], n = 36, pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const u = lerp(-1, 1, i / n), y = topAt(u * Wt);
      for (const [dz, dy] of prof) { const f = clamp(dz / 0.24, 0, 1); pos.push(u * lerp(Wt, shelfW(zH), f), lerp(y, shelf(u, zH), f) + dy, PZ + dz); }
    }
    const m = prof.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); idx.push(a, a + m, b, b, a + m, b + m); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    add("body", part(g, XMAT.fabric, C(K.hood), INSIDE));
    if (zCap > zH + 0.05) {
      const q = [], t = [], rows = Math.max(2, Math.ceil((zCap - zH) / 0.12)), c = 24;
      for (let r = 0; r <= rows; r++) { const z = lerp(zH - 0.01, zCap, r / rows), w = shelfW(z) + 0.02; for (let i = 0; i <= c; i++) { const u = lerp(-1, 1, i / c); q.push(u * w, shelf(u, z) - 0.002, z); } }
      for (let r = 0; r < rows; r++) for (let i = 0; i < c; i++) { const a = r * (c + 1) + i; t.push(a, a + c + 1, a + 1, a + 1, a + c + 1, a + c + 2); }
      const h = new THREE.BufferGeometry(); h.setAttribute("position", new THREE.Float32BufferAttribute(q, 3)); h.setIndex(t); h.computeVertexNormals();
      add("body", part(h, XMAT.fabric, C("#141517"), INSIDE));
      // Closed at the front (you looked into the bare nose there, painted side out).
      const y = shelf(0, zCap) - 0.03;
      if (FUS(zCap)[1] > y + 0.05) {
        const w = halfW(zCap, y) - 0.03;
        add("body", part(flatAt(new THREE.Shape(crossSection(zCap, 0.03, y).getPoints().map((p) => V2(p.y <= y + 1e-6 ? clamp(p.x, -w, w) : p.x, p.y))), zCap), XMAT.fabric, cCock, INSIDE));
      }
    }
  }

  // ---- the centre stack: from under the panel down and back between the seats
  const inner = CX - (CK.seatWidth ?? 0.5) / 2, wa = Math.min(0.17, inner - 0.012), Q = K.stack;
  const line = Q.pts.map(([z, y], i) => ({ z: PZ + z, y: FY + y, w: Q.w[i] ?? wa }));
  if (CX >= 0.55) line.at(-1).z += 0.045; // (Room for the feet to come round it, where the seats stand wide.)
  { const a = line.at(-2), b = line.at(-1), z = PZ - 0.4, t = (z - a.z) / (b.z - a.z); line.splice(-1, 0, { z, y: lerp(a.y, b.y, t), w: wa }); }
  // (Its two back corners cut off: a foot comes round them on the way into the seat.)
  { const b = line.at(-1), a = line.at(-2), z = b.z + 0.06; line.splice(-1, 0, { z, y: lerp(a.y, b.y, (z - a.z) / (b.z - a.z)), w: wa }); b.w = wa - 0.05; }
  line[0].z -= 0.003;
  let L = 0;
  line.forEach((p, i) => { if (i) L += Math.hypot(p.z - line[i - 1].z, p.y - line[i - 1].y); p.s = L; });
  const SW = 2 * Math.max(...line.map((p) => p.w));
  /** A place on the stack: x across, s along it; its y points back up it (to the panel), its z out of it. */
  const on = (x, s, up = 0) => {
    let i = 1;
    while (i < line.length - 1 && s > line[i].s) i++;
    const a = line[i - 1], b = line[i], t = (s - a.s) / (b.s - a.s), ty = V(0, a.y - b.y, a.z - b.z).normalize(), nz = V(0, ty.z, -ty.y), p = V(x, lerp(a.y, b.y, t), lerp(a.z, b.z, t)).addScaledVector(nz, up);
    return new THREE.Matrix4().makeBasis(V(-1, 0, 0), ty, nz).setPosition(p);
  };
  {
    const pos = [], sAt = [];
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], q = [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]];
      for (const [p, s] of q) { pos.push(s * p.w, p.y, p.z); sAt.push(p.s); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // (The picture lies on its side: along the stack runs across it.)
    const sOf = (p) => { let best = 0, d = 1e9; for (let i = 0; i < pos.length; i += 3) { const e = Math.abs(p.y - pos[i + 1]) + Math.abs(p.z - pos[i + 2]); if (e < d) { d = e; best = sAt[i / 3]; } } return best; };
    inPut(g, cOne, (q) => q.map((p) => inPlace(IN, IN.stack, sOf(p) / L, 0.5 - p.x / SW)), null, { mat: MAT.dark });
    // Its sides, down to the floor, and its back end.
    const wall = [];
    for (const s of [1, -1]) for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], w2 = 0.985, f = FY - 0.005; wall.push(s * a.w, a.y, a.z, s * a.w * w2, f, a.z, s * b.w, b.y, b.z, s * b.w, b.y, b.z, s * a.w * w2, f, a.z, s * b.w * w2, f, b.z); }
    const e = line.at(-1), f = FY - 0.005; wall.push(-e.w, e.y, e.z, e.w, e.y, e.z, -e.w * 0.985, f, e.z, e.w, e.y, e.z, e.w * 0.985, f, e.z, -e.w * 0.985, f, e.z);
    const h = new THREE.BufferGeometry(); h.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3)); h.computeVertexNormals();
    body(h, K.base, "fabric");
    // A soft rail along each edge.
    for (const s of [1, -1]) for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; body(cylinderBetween(V(s * a.w, a.y, a.z), V(s * b.w, b.y, b.z), 0.0065, 6), Q.rim, "gloss"); if (i < line.length - 1) body(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(s * b.w, b.y, b.z)), Q.rim, "gloss"); }
  }
  for (const [kind, x, s, w, h] of Q.screens) {
    const m = on(x, s, 0.0045), g = new THREE.PlaneGeometry(w, h);
    inPut(g, cOne, (q) => q.map((p) => inPlace(IN, kind === "low" ? IN.eng : IN[kind], 0.5 + p.x / w, 0.5 - p.y / h)), m, { mat: XMAT.display, noAO: true, noOcclude: true, screen: true });
    // its frame
    for (const [a, b, u, v] of [[w + 0.012, 0.006, 0, h / 2 + 0.003], [w + 0.012, 0.006, 0, -h / 2 - 0.003], [0.006, h, w / 2 + 0.003, 0], [0.006, h, -w / 2 - 0.003, 0]]) body(new THREE.BoxGeometry(a, b, 0.008).translate(u, v, 0.002).applyMatrix4(on(x, s)), "#151618");
  }
  const tall = new THREE.Matrix4().makeRotationX(Math.PI / 2); // (a cylinder's axis out of the stack)
  for (const q of Q.items) if (q.t === "knob" && q.up) stand(on(q.x, q.y).multiply(tall), q.r);

  // ---- the levers
  const lv = Q.levers, slots = [];
  let throttle = V(0, 0, 0);
  {
    const slot = (x, s, h, marks) => slots.push({ t: "slot", x, y: s, w: 0.009, h, marks });
    const stem = (x, s, up, lean, r = 0.005) => { const a = V(0, 0, 0).applyMatrix4(on(x, s, -0.004)), b = V(0, 0, 0).applyMatrix4(on(x, s + lean, up)); body(cylinderBetween(a, b, r, 6), "#a9adb2", "metal", MAT.metal); return b; };
    const grips = { embraer: [0.05, -0.008], two: lv.tight ? [0.012, -0.012] : [0.022, -0.022], pair: [0.024, -0.024], three: [0.021, 0, -0.021], single: [0.03] }[lv.kind];
    for (const x of grips) {
      const s = lv.s, up = lv.kind === "single" ? 0.07 : lv.kind === "embraer" ? 0.048 : 0.062, b = stem(x, s, up, 0.015, lv.kind === "single" ? 0.007 : 0.005);
      const g = { embraer: () => new THREE.CylinderGeometry(0.0155, 0.0155, 0.053, 16).applyMatrix4(RZ(Math.PI / 2)), two: () => soft(lv.tight ? 0.021 : 0.038, 0.034, 0.03, { r: 0.009 }), pair: () => soft(0.045, 0.036, 0.034, { r: 0.012 }), three: () => soft(0.0165, 0.045, 0.022, { r: 0.006 }), single: () => soft(0.074, 0.044, 0.048, { r: 0.018 }) }[lv.kind]();
      body(g.applyMatrix4(T(b.x, b.y, b.z)), { embraer: "#d9dbde", three: "#c6c9cd", single: "#6e7276", pair: lv.colour }[lv.kind] ?? lv.colour, lv.kind === "single" ? "leather" : "gloss");
      if (lv.kind === "three") body(new THREE.BoxGeometry(0.01, 0.012, 0.002).applyMatrix4(T(b.x, b.y - 0.006, b.z - 0.0115)), "#c2261c", "gloss");
      slot(x, s - 0.03, 0.12, grips.indexOf(x) === 0 ? ["TO/GA", "CON", "CLB", "", "IDLE"] : []);
      throttle = b;
    }
    if (lv.kind !== "three" && grips.length > 1) throttle = V((grips[0] + grips[1]) / 2, throttle.y, throttle.z);
    const small = ([x, s, marks], c, paddle, up = 0.045) => { const b = stem(x, s - 0.035, up, 0.006, 0.0035); body(soft(...paddle, { r: 0.005 }).applyMatrix4(T(b.x, b.y, b.z)), c, "gloss"); slot(x, s, 0.1, marks); };
    if (lv.flap) small(lv.flap, lv.kind === "embraer" ? "#e4e6e8" : lv.kind === "single" ? "#3a3d41" : "#dcdee1", lv.kind === "embraer" ? [0.026, 0.032, 0.01] : [0.026, 0.024, 0.013]);
    if (lv.speed) small(lv.speed, "#2a2d31", [0.022, 0.022, 0.014], 0.04);
    if (lv.blue) small(lv.blue, "#1f5fb0", [0.018, 0.05, 0.016], 0.05);
    // The parking brake: a small T-handle on its own marked plate, on the free place nearest to where the real one is. (It
    // used to be a bare red bar, crooked and unmarked, put by eye: in the Global it went through the cursor knob; owner, 26 Dec.)
    if (lv.brake) {
      const pw = 0.056, ph = 0.036, busy = [], box = (x, y, w, h) => busy.push([x - w / 2, x + w / 2, y - h / 2, y + h / 2]), W2 = wa * 2;
      for (const q of [...Q.items, ...Q.screens.map(([, x, y, w, h]) => ({ x, y, w: w + 0.02, h: h + 0.02 }))]) { const r = 3.6 * (q.r ?? 0); if (q.t !== "txt") box(q.x, q.y, Math.max(q.w ?? 0, r), Math.max(q.h ?? 0.03, r)); }
      for (const q of slots) box(q.x - 0.005, q.y - 0.004, 0.042, q.h + 0.024);
      for (const x of grips) box(x, lv.s, 0.052, 0.09);
      if (Q.balls) for (const d of [1, -1]) box(d * 0.112, Q.balls, 0.074, 0.106);
      for (const a of Q.aft) box(0, a.y, { eng2: W2 * 0.92, trim: a.w ?? W2 * 0.9, engs3: 0.07, radio: (a.w ?? 0) * 0.9, dim: 0.18, ccd: 0.08, ccd2: W2 * 0.9 }[a.t], { eng2: 0.095, trim: 0.062, engs3: 0.05, radio: 0.05, dim: 0.045, ccd: 0.09, ccd2: 0.07 }[a.t]);
      let best = null;
      for (let x = -wa + pw / 2 + 0.004; x <= wa - pw / 2 - 0.004; x += 0.002) for (let y = line[2].s + ph / 2; y <= L - 0.022 - ph / 2; y += 0.002) {
        if (Math.abs(x) + pw / 2 > wa - 0.003 - Math.max(0, y + ph / 2 - (L - 0.06)) * (5 / 6)) continue; // (its corners are cut off)
        if (busy.some(([a, b, c, d]) => x + pw / 2 > a - 0.002 && x - pw / 2 < b + 0.002 && y + ph / 2 > c - 0.002 && y - ph / 2 < d + 0.002)) continue;
        const e = Math.hypot(x - lv.brake[0], y - lv.brake[1]); if (!best || e < best[2]) best = [x, y, e];
      }
      if (!best) throw new Error(`${id}: no free place for the parking brake`);
      if (process.env.KIT_BRAKE) console.log(`BRAKE ${id} ${best.map((v) => v.toFixed(3))} of ${L.toFixed(3)}, half ${wa.toFixed(3)}`);
      const [x, y] = best; slots.push({ t: "park", x, y, w: pw, h: ph });
      body(cylinderBetween(V(0, 0, 0).applyMatrix4(on(x, y - 0.005)), V(0, 0, 0).applyMatrix4(on(x, y - 0.005, 0.02)), 0.0045, 10), "#a9adb2", "metal", MAT.metal);
      body(soft(0.034, 0.0115, 0.0125, { r: 0.005 }).applyMatrix4(on(x, y - 0.005, 0.021)), "#a3231c", "gloss");
    }
    // Trackballs in their housings, or the padded cursor controller.
    if (Q.balls) for (const s of [1, -1]) { body(new THREE.SphereGeometry(1, 16, 10).applyMatrix4(new THREE.Matrix4().makeScale(0.034, 0.05, 0.036)).applyMatrix4(on(s * 0.112, Q.balls, 0.004)), "#43474c", "gloss"); body(new THREE.SphereGeometry(0.012, 12, 8).applyMatrix4(on(s * 0.112, Q.balls - 0.022, 0.03)), "#101113", "gloss"); }
    for (const a of Q.aft) if (a.t === "ccd") { body(soft(0.076, 0.085, 0.036, { r: 0.016, puff: 0.008 }).applyMatrix4(on(0, a.y, 0.016)), "#17181a", "gloss"); }
  }

  // ---- what the pilots hold
  const wide0 = Math.min(halfW(PZ - 0.7, FY + 0.6), halfW(PZ - 0.95, FY + 0.1), halfW(PZ - 0.25, FY + 0.1)) - 0.12, stickX = Math.min(wide0, CX + 0.4); // (never further out than the arm falls beside the seat)
  const [hx, hy] = { embraer: [0.118, 0.728], pilatus: [0.128, 0.735], honda: [0.14, 0.73], citation: [0.142, 0.735], column: [0.157, 0.735] }[K.yoke] ?? [0, 0];
  const hands = K.stick ? [[stickX, FY + 0.775, PZ - 0.445], [CX - 0.13, FY + 0.6, PZ - 0.5]] : [1, -1].map((d) => [CX + d * hx, FY + hy, PZ - 0.345]);
  for (const side of [1, -1]) {
    const x = side * CX;
    const tube = (pts, r, c, sp = "leather", n = 20) => body(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, b, d = 0]) => V(x + a, FY + b, PZ - 0.34 + d))), n, r, 8), c, sp);
    const button = (dx, y, dz, c) => body(new THREE.SphereGeometry(0.0065, 8, 6).applyMatrix4(T(x + dx, FY + y, PZ - 0.34 + dz)), c, "gloss");
    if (K.stick) {
      const sx = side * stickX;
      body(soft(0.13, 0.03, 0.26, { r: 0.014 }).applyMatrix4(at(sx, FY + 0.612, PZ - 0.7)), "#26282b", "leather");
      for (const [r0, r1, y, h] of [[0.052, 0.046, 0.606, 0.014], [0.044, 0.036, 0.62, 0.016], [0.034, 0.025, 0.636, 0.018]]) body(new THREE.CylinderGeometry(r1, r0, h, 16).applyMatrix4(T(sx, FY + y, PZ - 0.44)), "#161719", "leather");
      const grip = new THREE.CatmullRomCurve3([V(sx, FY + 0.63, PZ - 0.44), V(sx, FY + 0.7, PZ - 0.435), V(sx, FY + 0.76, PZ - 0.445), V(sx, FY + 0.815, PZ - 0.43)]);
      body(new THREE.TubeGeometry(grip, 8, 0.019, 10), "#141518");
      body(pad(0.042, 0.04, 0.05, at(sx, FY + 0.82, PZ - 0.43, 0.3), 0.016), "#141518");
      body(new THREE.SphereGeometry(0.007, 8, 6).applyMatrix4(T(sx - side * 0.012, FY + 0.843, PZ - 0.436)), "#d02a2a", "gloss");
    } else {
      // The shaft: out of the panel, or a column up from the floor between the knees.
      const floorColumn = K.yoke === "column" || K.yoke === "citation";
      if (floorColumn) { body(cylinderBetween(V(x, FY - 0.005, PZ - 0.23), V(x, FY + 0.6, PZ - 0.325), 0.021, 12), "#24262a"); body(new THREE.CylinderGeometry(0.03, 0.05, 0.05, 14).applyMatrix4(T(x, FY + 0.02, PZ - 0.234)), "#17181a", "leather"); body(cylinderBetween(V(x, FY + 0.585, PZ - 0.323), V(x, FY + 0.64, PZ - 0.332), 0.026, 12), "#24262a"); }
      else body(cylinderBetween(V(x, FY + 0.585, PZ), V(x, FY + 0.65, PZ - 0.325), 0.019, 12), "#2a2d31");
      if (K.yoke === "embraer") {
        // Embraer's ram's horns: a pale shield in the middle, a horn sweeping up, out and down each side.
        const s = new THREE.Shape(); [[-0.043, 0.05], [0.043, 0.05], [0.036, -0.03], [0.024, -0.105], [-0.024, -0.105], [-0.036, -0.03]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
        body(new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }).applyMatrix4(T(x, FY + 0.65, PZ - 0.365)), "#dcdde0", "gloss");
        body(pad(0.05, 0.022, 0.012, T(x, FY + 0.678, PZ - 0.374), 0.004), "#b9bcc1", "gloss");
        for (const d of [1, -1]) {
          tube([[d * 0.02, 0.665, 0.005], [d * 0.045, 0.715], [d * 0.07, 0.752], [d * 0.098, 0.745], [d * 0.132, 0.72], [d * 0.163, 0.7]], 0.0155, "#17181a");
          tube([[d * 0.07, 0.7605], [d * 0.098, 0.7535], [d * 0.132, 0.7285], [d * 0.16, 0.71]], 0.0125, "#d5d7da", "gloss", 12);
          button(d * 0.07, 0.768, -0.008, d > 0 ? "#d02a2a" : "#e8e8e8");
        }
      } else if (K.yoke === "pilatus") {
        // Pilatus: a pale Y in the middle, black grips curving up at its ends.
        body(pad(0.062, 0.115, 0.026, T(x, FY + 0.625, PZ - 0.352), 0.012), "#d3d5d8", "gloss");
        for (const d of [1, -1]) {
          body(cylinderBetween(V(x + d * 0.012, FY + 0.65, PZ - 0.348), V(x + d * 0.082, FY + 0.678, PZ - 0.343), 0.014, 10), "#d3d5d8", "gloss");
          tube([[d * 0.078, 0.676], [d * 0.106, 0.683], [d * 0.12, 0.71], [d * 0.13, 0.75], [d * 0.118, 0.793]], 0.0175, "#17181a");
          tube([[d * 0.116, 0.695], [d * 0.128, 0.665], [d * 0.122, 0.64]], 0.013, "#17181a", "leather", 8);
          button(d * 0.112, 0.8, -0.014, d > 0 ? "#d02a2a" : "#e8e8e8");
        }
      } else {
        // A wide middle and an upright grip each side: Cessna's silver cap, or the others' black.
        const cap = K.yoke === "citation" ? "#a9adb3" : "#2b2e33", w = K.yoke === "column" ? 0.15 : 0.135;
        body(pad(w * 1.3, 0.05, 0.034, T(x, FY + 0.655, PZ - 0.35), 0.014), cap, "gloss");
        if (K.yoke === "citation") body(pad(w * 1.28, 0.016, 0.036, T(x, FY + 0.627, PZ - 0.351), 0.007), "#e2e4e6", "gloss");
        for (const d of [1, -1]) {
          tube([[d * w * 0.55, 0.652], [d * w * 0.9, 0.66], [d * w * 1.06, 0.695], [d * w * 1.06, 0.745], [d * w * 0.96, 0.8]], 0.0175, "#17181a");
          button(d * w * 0.94, 0.808, -0.014, d > 0 ? "#d02a2a" : "#e8e8e8");
        }
      }
    }
    // Rudder pedals.
    for (const s of [-1, 1]) {
      add("body", part(pad(0.085, 0.11, 0.018, at(x + s * 0.09, FY + 0.075, PZ - 0.02, -0.45), 0.008), MAT.metal, C("#6a6e74"), INSIDE));
      add("body", part(cylinderBetween(V(x + s * 0.09, FY + 0.08, PZ + 0.02), V(x + s * 0.09, FY + 0.4, PZ + 0.12), 0.01, 6), MAT.metal, C("#a3a8ae"), INSIDE));
    }
  }

  // ---- the console along each wall
  for (const side of [1, -1]) {
    const top = FY + K.console.top, zA = PZ - 0.002, zB = Math.max(CK.bulkheadZ + 0.04, side > 0 ? D.z1 + 0.07 : -Infinity, PZ - 1.2), xi = CX + (CK.seatWidth ?? 0.5) / 2 + 0.085;
    if (zA - zB < 0.3) continue;
    const n = Math.ceil((zA - zB) / 0.1), rows = [];
    for (let i = 0; i <= n; i++) { const z = lerp(zA, zB, i / n), o = wallX(z, top), a = Math.min(K.stick ? Math.min(xi, stickX - 0.075) : xi, o - 0.03); const A = Math.max(0.2, a); let f = FY - 0.005; while (f < top - 0.05 && (wallX(z, f) < A || FUS(z)[2] > f - 0.02)) f += 0.01; rows.push({ z, o, a: A, f }); }
    const topG = [], wall = [];
    for (let i = 1; i < rows.length; i++) {
      const p = rows[i - 1], q = rows[i], P = (x, y, z) => [side * x, y, z];
      topG.push(...P(p.a, top, p.z), ...P(p.o, top, p.z), ...P(q.a, top, q.z), ...P(q.a, top, q.z), ...P(p.o, top, p.z), ...P(q.o, top, q.z));
      wall.push(...P(p.a, top, p.z), ...P(q.a, top, q.z), ...P(p.a, p.f, p.z), ...P(p.a, p.f, p.z), ...P(q.a, top, q.z), ...P(q.a, q.f, q.z));
      body(cylinderBetween(V(side * p.a, top, p.z), V(side * q.a, top, q.z), 0.011, 8), K.console.colour, "leather");
    }
    { const e = rows.at(-1); wall.push(side * e.a, top, e.z, side * e.o, top, e.z, side * e.a, e.f, e.z, side * e.a, e.f, e.z, side * e.o, top, e.z, side * wallX(e.z, e.f), e.f, e.z); }
    const mk = (a) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g; };
    const cw = 0.3, cl = IN.console.h / (IN.console.w / cw);
    inPut(mk(topG), cOne, (q) => q.map((p) => inPlace(IN, IN.console, clamp((Math.abs(p.x) - rows[0].a + 0.01) / cw, 0, 1), clamp((zA - p.z) / cl, 0, 1))), null, { mat: MAT.dark });
    body(mk(wall), K.console.colour, "leather");
    if (K.console.items === "ccd") { body(soft(0.07, 0.03, 0.12, { r: 0.012 }).applyMatrix4(T(side * (rows[3].a + 0.05), top + 0.014, PZ - 0.42)), "#17181a", "gloss"); body(new THREE.SphereGeometry(0.014, 12, 8).applyMatrix4(T(side * (rows[3].a + 0.05), top + 0.03, PZ - 0.395)), "#3a3d42", "gloss"); }
  }

  // ---- the ceiling panel, where that playne has one, and the folded-up head-up displays
  const O = K.overhead;
  if (O) {
    const z = S.windshield.lower[0][0] - 0.3;
    let y = FUS(z)[1];
    while (Math.min(...[-0.17, 0.17].map((d) => halfW(z + d, y + 0.03))) < O.w / 2 + 0.05) y -= 0.01;
    if (y - FY > 1.34) {
      const pod = O.kind === "pc24" ? 0.07 : 0.05, m = new THREE.Matrix4().compose(V(0, y - (pod - 0.05) / 2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI, 0, "YXZ")), V(1, 1, 1));
      inPut(soft(O.w, O.h, pod, { r: 0.012, n: [1, 1] }), cOne, (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.overhead, p.x / O.w + 0.5, 0.5 - p.y / O.h)) : [0, 1, 2].map(() => spot(IN, IN_SPOTS, "ink"))), m, { mat: MAT.dark });
      // Switches that stand out of it.
      const up = (x, y_, h) => m.clone().multiply(T(x, y_, pod / 2)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(T(0, h / 2, 0));
      if (O.kind === "pc24") { for (const s of [1, -1]) { body(new THREE.CylinderGeometry(0.024, 0.027, 0.018, 20).applyMatrix4(up(s * 0.1, -0.01, 0.018)), "#c9ccd0", "metal", MAT.metal); body(new THREE.BoxGeometry(0.009, 0.026, 0.046).applyMatrix4(up(s * 0.1, -0.01, 0.026)), "#17181a", "gloss"); } for (let i = 0; i < 6; i++) body(new THREE.CapsuleGeometry(0.0045, 0.016, 3, 6).applyMatrix4(up(-0.115 + i * 0.046, -0.095, 0.024)), "#eceef0", "gloss"); for (let i = 0; i < 4; i++) body(new THREE.CapsuleGeometry(0.0045, 0.016, 3, 6).applyMatrix4(up(-0.045 + i * 0.03, 0.062, 0.024)), "#eceef0", "gloss"); }
      if (O.kind === "pc12") for (const [x, y_, c] of [[-0.02, 0.06, 0], [0.035, 0.06, 0], [-0.05, 0.02, 0], [-0.02, 0.02, 0], [0.065, 0.02, 0], [-0.05, -0.015, 0], [-0.02, -0.015, 0], [0.065, -0.015, 0], [0.125, 0.06, 1], [-0.135, 0, 0], [-0.105, 0, 0], ...[-0.06, -0.044, -0.028, -0.012, 0.03, 0.046, 0.062, 0.105, 0.128].map((q) => [q, -0.085, 0])]) body(new THREE.CapsuleGeometry(0.0035, 0.014, 3, 6).applyMatrix4(up(x, y_, 0.02)), c ? "#c4231c" : "#2a2c30", "gloss");
    }
  }
  for (const s of K.hud ?? []) {
    const z = PZ - 0.36, x = s * CX;
    let y = FUS(z)[1];
    while (y > FY + 1.3 && Math.min(halfW(z - 0.14, y + 0.03), halfW(z + 0.14, y + 0.03)) - LIN < Math.abs(x) + 0.1) y -= 0.01;
    if (y < FY + 1.42) continue;
    body(pad(0.15, 0.05, 0.24, T(x, y - 0.005, z - 0.02), 0.018), "#2b2e33", "gloss");
    // Its glass, folded up level in front of it: a solid pane in a frame, on two arms from the box (a bare wire loop
    // hung there before).
    const sh = (w, d, r) => { const q = new THREE.Shape(); q.moveTo(-w, 0); q.lineTo(w, 0); q.lineTo(w, d - r); q.quadraticCurveTo(w, d, w - r, d); q.lineTo(-w + r, d); q.quadraticCurveTo(-w, d, -w, d - r); return q; };
    const flat = (g, y1) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.12)).applyMatrix4(T(x, y1, z + 0.118));
    body(flat(new THREE.ExtrudeGeometry(sh(0.092, 0.125, 0.025), { depth: 0.008, bevelEnabled: false }), y - 0.004), "#1b1d20", "satin");
    body(flat(new THREE.ExtrudeGeometry(sh(0.08, 0.11, 0.02), { depth: 0.003, bevelEnabled: false }), y - 0.0115), "#39505a", "gloss");
    for (const e of [1, -1]) body(pad(0.014, 0.012, 0.05, T(x + e * 0.07, y - 0.008, z + 0.11), 0.004), "#17181a", "satin");
  }

  // ---- what the painter needs to know
  rig.panelInfo = {
    kind: id, base: K.base, w: PW, h: PHH, y0: K.bottom, band: null, keys: K.keys ?? "", tall: K.tall ? tallPlace("pfd").w : 0, inset: K.inset ?? "", low: Q.low ?? "sys",
    screens: [...K.screens, ...(K.small ?? [])], items: K.panel, gear: K.gear, win: W, top: K.top, wt: Wt, eng: (S.engines?.length ? 2 : 1) + (S.centreEngine ? 1 : 0),
    stack: { w: SW, len: L, items: [...Q.items, ...slots], screens: Q.screens, aft: Q.aft, wa, rim: Q.rim }, console: K.console, overhead: O ?? null,
  };
  /** Just under the hood and the shelf (the footwell's front wall ends there). */
  const under = (x) => Math.min(topAt(clamp(x, -Wt, Wt)), FRONT) - 0.02;
  return { hands, throttle, stickX, under };
}
