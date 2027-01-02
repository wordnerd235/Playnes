// The performance budget (docs/ENGINE.md): flies the game as an iPad at Sharpest on the stand-in map and counts the work in every
// frame. Counts, not milliseconds: they are nearly the same on any computer (a slower one gets more of the map per frame), and nearly
// every stutter so far was one of them going wrong.
//   node tools/smoke-budget.cjs <address of a Test3 build> [folder]       (part of: node tools/check.mjs test3)
// A limit is only raised together with a line in docs/ENGINE.md that says why, and after the owner's iPad has flown it.
const { chromium } = require("playwright"), fake = require("./longflight/map.cjs");
const BASE = process.argv[2] ?? process.env.BASE ?? "http://127.0.0.1:4173/";
const BUDGET = {
  draws: 400, // drawing orders in a frame, the usual (median)
  passes: 24, // of those, steps over the whole picture
  triangles: 1e6, // the usual
  sentMost: 6e6, // bytes sent to the chip in the worst frame
  sentFriend: 18.5e6, // the same while a friend's playne, one not seen before, is loading: one picture of 2048 x 2048 (16.8) and the map's usual; a second picture, of any size, is too much
  sentUsual: 1e6, // in all but the worst twentieth
  firstDraws: 0, // shaders drawn with for the first time in a picture that is shown (building them beforehand, beside the drawing, is fine)
  remade: 0, // picture buffers made anew
  swapMost: 60, // map pieces changed on screen in one frame, past the first seconds
  chipMB: 330, // everything on the chip
  growMB: 1, // more on the chip after the same flight again and again: everything big (over 0.4 MB), which the map's pieces aren't
  growThings: 0, // things in the scene, and shaders, more after the same flight again and again
  pageMB: 4, // more held by the page after the same flight again
};
let bad = 0;
const check = (ok, what) => (console.log(`${ok ? "ok  " : "FAIL"} ${what}`), ok || bad++);

/** Runs in the page before the game: counts what goes to the graphics chip. */
function counters() {
  const P = WebGL2RenderingContext.prototype, M = (window.__chip = { draws: 0, passes: 0, tris: 0, sent: 0, built: [], first: [], remade: 0, held: 0, big: 0, armed: false });
  const size = new WeakMap(), bound = {}, drawn = new WeakSet(); let unit = 0, prog = null, rb = null, dot = false, cut = false;
  const bytes = (f) => ({ 0x881a: 8, 0x8229: 1, 0x822d: 2, 0x8814: 16, 0x81a5: 2, 0x822b: 2, 0x8051: 3 })[f] ?? ((f >= 0x9274 && f <= 0x9279) || (f >= 0x83f0 && f <= 0x83f3) ? 0.6 : 4);
  const after = (n, f) => { const own = P[n]; if (own) P[n] = function (...a) { const r = own.apply(this, a); f(a, r, this); return r; }; };
  const hold = (o, v) => { if (o) { const was = size.get(o) ?? 0; M.held += v - was; M.big += (v > 4e5 ? v : 0) - (was > 4e5 ? was : 0); size.set(o, v); } }, drop = ([o]) => { if (o && size.has(o)) { const was = size.get(o); M.held -= was; if (was > 4e5) M.big -= was; size.delete(o); } };
  const pic = (t) => bound[`${unit}:${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`], data = (a) => { for (const v of a) if (ArrayBuffer.isView(v)) M.sent += v.byteLength; else if (v && v.width && v.height) M.sent += v.width * v.height * 4; };
  after("activeTexture", ([u]) => (unit = u)); after("bindTexture", ([t, o]) => (bound[`${unit}:${t}`] = o)); after("bindBuffer", ([t, o]) => (bound[t] = o)); after("bindRenderbuffer", ([, o]) => (rb = o)); after("useProgram", ([p]) => (prog = p));
  // (A target of the picture's own size, made in flight: everything was made anew. A playne's pictures are that big too, but nothing is drawn into them.)
  const fresh = new WeakSet(), made = (w, h, o) => M.armed && w * h > 300_000 && o && fresh.add(o);
  after("texStorage2D", ([t, l, f, w, h]) => (hold(pic(t), w * h * bytes(f) * (l > 1 ? 1.33 : 1) * (t === 0x8513 ? 6 : 1)), made(w, h, pic(t)))); after("texStorage3D", ([t, l, f, w, h, d]) => hold(pic(t), w * h * d * bytes(f) * (l > 1 ? 1.33 : 1)));
  after("texImage2D", (a) => { if (a[1] === 0 && a.length === 9) { hold(pic(a[0]), a[3] * a[4] * bytes(a[2])); if (!a[8]) made(a[3], a[4], pic(a[0])); } data(a); });
  after("bufferData", ([t, d]) => (hold(bound[t], typeof d === "number" ? d : d ? d.byteLength : 0), data([d]))); after("bufferSubData", data); for (const n of ["texSubImage2D", "texSubImage3D", "compressedTexSubImage2D", "compressedTexSubImage3D"]) after(n, data);
  after("renderbufferStorage", ([, f, w, h]) => (hold(rb, w * h * bytes(f)), M.armed && w * h > 300_000 && M.remade++)); for (const n of ["deleteTexture", "deleteBuffer", "deleteRenderbuffer"]) after(n, drop);
  after("framebufferTexture2D", ([, , , o]) => o && fresh.has(o) && (fresh.delete(o), M.remade++));
  const name = (p) => (p.__name ??= "shader"); after("shaderSource", ([s, t]) => (s.__name = (t.match(/#define SHADER_NAME (\S+)/) ?? [])[1])); after("attachShader", ([p, s]) => (p.__name = s.__name ?? p.__name));
  after("linkProgram", ([p]) => M.armed && M.built.push(name(p)));
  // (A picture of one dot is the game drawing something ahead of time, on purpose: engine3.ts, drawOnce. That one may be the first.)
  after("scissor", ([, , w, h]) => (dot = w * h <= 1)); after("enable", ([c]) => c === 0x0c11 && (cut = true)); after("disable", ([c]) => c === 0x0c11 && (cut = false));
  const draw = (mode, n, k) => { M.draws++; if (mode === 4) M.tris += (n / 3) * k; if (n <= 6 && k === 1) M.passes++; if (prog && !drawn.has(prog)) { drawn.add(prog); if (M.armed && !(dot && cut)) M.first.push(name(prog)); } };
  // (Counted, not drawn: that is what takes long without a graphics chip, and no count depends on it.)
  P.drawElements = function (m, n) { draw(m, n, 1); }; P.drawArrays = function (m, _, n) { draw(m, n, 1); }; P.drawRangeElements = function (m, _, __, n) { draw(m, n, 1); };
  P.drawElementsInstanced = function (m, n, _, __, k) { draw(m, n, k); }; P.drawArraysInstanced = function (m, _, n, k) { draw(m, n, k); };
}

const mid = (L, q = 0.5) => [...L].sort((a, b) => a - b)[Math.min(L.length - 1, Math.floor(L.length * q))];
/** What each flight does, `t` seconds in. */
const FLIGHTS = {
  // Low and fast, weaving: the map works hardest.
  f16: { secs: 24, friend: "global8000", move: (s, t, a) => { const u = Math.max(0, t - 4), w = Math.max(0, t - 8); Object.assign(s, { onGround: t < 4, speed: Math.min(230, 20 + t * 24), heading: a.heading + 25 * Math.sin(w / 3), alt: a.alt + Math.min(600, 12 * u * u), pitch: t < 4 ? 0 : 8, bank: 30 * Math.sin(w / 3), vs: 0, gamma: 0, gearDown: t < 6 }); } },
  // Snap rolls with the smoke on: the camera and the playne turn over.
  s2b: { secs: 16, friend: "ch47", smoke: true, move: (s, t, a) => { const u = Math.max(0, t - 3); Object.assign(s, { onGround: t < 3, speed: Math.min(65, 15 + t * 15), heading: a.heading, alt: a.alt + Math.min(400, 9 * u * u), pitch: 5, bank: t > 7 && t < 12 ? (((t - 7) * 290 + 180) % 360) - 180 : 0, vs: 0, gamma: 0 }); } },
};

(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--js-flags=--expose-gc"] });
  const c = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true, reducedMotion: "reduce" });
  await fake.route(c);
  await c.addInitScript(counters);
  await c.addInitScript(() => { localStorage.setItem("playnes-test3.seeded", "1"); localStorage.setItem("playnes-test3.settings.v1", JSON.stringify({ world: "google", googleKey: "from-network", mapDetail: 5, clouds: true })); Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 }); });
  const p = await c.newPage(); p.setDefaultTimeout(90000); p.on("pageerror", (e) => check(false, `page error: ${e.message.slice(0, 160)}`));
  await p.goto(`${BASE}?tier=medium`); await p.waitForSelector(".big-go"); await p.evaluate(() => document.querySelector(".big-go").click()); await p.waitForSelector(".home-grid");
  const fly = async (id, secs = FLIGHTS[id].secs) => {
    await p.evaluate((id) => { const g = window.playnes, x = g.progress; x.tourDone = x.stuntTourDone = x.unlockAll = true; x.selectedPlane = id; g.settings.walkStart = false; g.freeSave = null; window.__chip.armed = false; if (g.flight) { g.endFlight(); g.screens.home(); } g.startMission({ kind: "sandbox", airport: "TRI" });
      // (This computer's own pace must not turn anything down.)
      const iv = setInterval(() => { const e = g.world?.engine; if (!e?.renderer) return; clearInterval(iv); e.setAutoResolution(false); e.onFrameTime = () => {}; e.testing = true; }, 5); }, id);
    await p.waitForFunction(() => window.playnes.flight?.freeReady);
    const r = await p.evaluate(async ({ secs, move, url }) => {
      const M = window.__chip, g = window.playnes, e = g.world.engine, s = g.flight.s, f = new Function(`return ${move}`)(), at = { lat: s.lat, lon: s.lon }, from = { alt: s.alt, heading: s.heading }, L = [];
      let map = null; e.scene.traverse((o) => { if (o.tilesRenderer) map = o.tilesRenderer; });
      let before = new Set(map?.visibleTiles ?? []); g.flight.onLowGround = null; M.armed = true;
      // Half way a friend comes by: from a kilometre off to close by, and away again.
      let friend = null, loading = false; const V = e.cam.position.constructor;
      const put = (q) => { const m = friend.modelMatrix.clone?.() ?? friend.modelMatrix, c = e.cam.position, dir = new V(); e.cam.getWorldDirection(dir); const far = 60 + 220 * Math.abs(q - 4.5); m[12] = c.x + dir.x * far; m[13] = c.y + dir.y * far; m[14] = c.z + dir.z * far; if (!m[15]) m[0] = m[5] = m[10] = m[15] = 1; friend.modelMatrix = m; };
      // (Counted from the end of one drawn picture to the end of the next. By a timer after each, things sent just before one and just
      // after the other counted as one frame's, now and then.)
      let did = null; const render = e.render, own = Object.hasOwn(e, "render"), fresh = () => (M.draws = M.passes = M.tris = M.sent = 0);
      e.render = (...a) => { const r = render.apply(e, a); did = [M.draws, M.passes, M.tris, M.sent + (did?.[3] ?? 0)]; fresh(); return r; }; fresh();
      // A step of 1/30 s for every frame drawn, however long this computer takes.
      for (let k = 0; k < secs * 30; k += 1) {
        const t = k / 30; f(s, t, from); if (k === 60 && url) (loading = true), void e.loadModel(new URL(`models/${url}.glb`, location.href).href).then((m) => ((friend = m), (loading = false))); if (k === 210 && loading) k--; if (friend && t > 8) put(t - 8); const d = s.speed / 30, h = (s.heading * Math.PI) / 180; at.lat += (d * Math.cos(h)) / 111320; at.lon += (d * Math.sin(h)) / 89000; Object.assign(s, at);
        did = null; await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
        const now = new Set(map?.visibleTiles ?? []); let swap = 0; for (const x of now) if (!before.has(x)) swap++; before = now;
        if (!did) { k--; continue; } L.push([t, ...did, swap, loading || (friend && t < 8)]);
      }
      if (own) e.render = render; else delete e.render;
      M.armed = false; friend?.destroy(); for (let k = 0; k < 3; k++) window.gc?.();
      return { L, built: M.built.splice(0), first: M.first.splice(0), remade: ((k) => ((M.remade = 0), k))(M.remade), held: M.held / 1e6, big: M.big / 1e6, things: e.scene.children.length + e.nearScene.children.length + e.placed.size, shaders: e.renderer.info.programs.length, page: performance.memory.usedJSHeapSize / 1e6, pieces: before.size, map: !!map, friend: !!friend };
    }, { secs, move: FLIGHTS[id].move.toString(), url: secs > 15 ? FLIGHTS[id].friend : null });
    return r;
  };
  const T = Date.now();
  for (const id of ["f16", "s2b"]) {
    const r = await fly(id), L = r.L.filter((x) => x[1]), late = L.filter((x) => x[0] > 2), col = (k, l = L) => l.map((x) => x[k]), n = (v) => Math.round(v), mb = (v) => `${(v / 1e6).toFixed(2)} MB`, names = (l) => (l.length ? `: ${[...new Set(l)].slice(0, 6).join(", ")}` : "");
    console.log(`-- ${id}: ${L.length} frames, ${r.pieces} map pieces (${((Date.now() - T) / 1000).toFixed(0)} s)`);
    check(r.map && r.pieces > 30, "the map is there");
    check(r.friend, "and a friend's playne comes by");
    check(mid(col(1)) <= BUDGET.draws, `${n(mid(col(1)))} drawing orders a frame (at most ${BUDGET.draws})`);
    check(mid(col(2)) <= BUDGET.passes, `${n(mid(col(2)))} steps over the whole picture (${BUDGET.passes})`);
    check(mid(col(3)) <= BUDGET.triangles, `${n(mid(col(3)) / 1000)}k triangles (${BUDGET.triangles / 1000}k)`);
    const some = (f) => Math.max(...col(4, L.filter(f))), loads = (x) => x[6];
    check(some((x) => !loads(x)) <= BUDGET.sentMost, `${mb(some((x) => !loads(x)))} sent to the chip in the worst frame (${mb(BUDGET.sentMost)})`);
    check(some(loads) <= BUDGET.sentFriend, `${mb(some(loads))} while a friend's playne loads (${mb(BUDGET.sentFriend)})`);
    check(mid(col(4), 0.95) <= BUDGET.sentUsual, `${mb(mid(col(4), 0.95))} in all but the worst twentieth (${mb(BUDGET.sentUsual)})`);
    check(r.first.length <= BUDGET.firstDraws, `${r.first.length} shaders first used in a picture of the flight${names(r.first)} (${r.built.length} built beforehand)`);
    check(r.remade <= BUDGET.remade, `${r.remade} picture buffers made anew`);
    check(Math.max(...col(5, late)) <= BUDGET.swapMost, `${Math.max(...col(5, late))} map pieces changed in the worst frame (${BUDGET.swapMost})`);
    check(r.held <= BUDGET.chipMB, `${n(r.held)} MB on the chip (${BUDGET.chipMB})`);
  }
  // The same short flight again and again: nothing may stay behind.
  const again = []; for (let k = 0; k < 5; k++) again.push(await fly("s2b", 1));
  const more = (of) => Math.min(...again.slice(3).map(of)) - Math.min(...again.slice(0, 3).map(of)), page = more((r) => r.page);
  check(more((r) => r.big) <= BUDGET.growMB, `the same flight again and again: ${more((r) => r.big).toFixed(1)} MB more on the chip (${BUDGET.growMB}), besides the map's own store`);
  for (const [k, n] of [["things", "things in the scene"], ["shaders", "shaders"]]) check(more((r) => r[k]) <= BUDGET.growThings, `and ${more((r) => r[k])} ${n} more (${again.map((r) => r[k]).join(", ")})`);
  check(page <= BUDGET.pageMB, `and ${page.toFixed(1)} MB more held by the page (${BUDGET.pageMB})`);
  console.log(`${((Date.now() - T) / 1000).toFixed(0)} s`);
  await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 300)); process.exit(1); });
