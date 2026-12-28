// How Google's map loads and swaps its pieces on a pretend laptop or iPad, on the same low flight past Kingsport, weaving
// gently. Run it on BOTH whenever the map's loading changes, against the build before: until 27 Dec 2026 only the iPad was
// ever measured, and the owner's laptop paid for it. Nothing is drawn (this machine has no graphics chip), so it says
// nothing about frame rate; frame times like the owner's laptop's (49 fps) are fed to the game's own controls.
//   node tools/mapflight.cjs <address of a Test3 build> <laptop|ipad|phone> [seconds]
// Each run opens Google's map once (1,000 a month are free). The TOTAL line counts what happens after the first 20 s:
// swaps; fin/coa: to finer / to coarser; back: undone within 15 s (backFar: over 5 km away); pop: sudden, not faded
// (sudden ones back to coarser are the flicker on far hills); b: by distance (to 1.5, 5, 15 km, further).
const { chromium } = require("playwright");
(async () => {
  const [base, name = "laptop", secs = "56"] = process.argv.slice(2), phone = name === "phone", ipad = name === "ipad" || phone, etc = ipad ? 1 : 0, turn = 0, detail = phone ? 5 : 3, query = "";
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const c = await b.newContext({ ...(phone ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", screen: { width: 402, height: 874 }, deviceScaleFactor: 3 } : {}), viewport: phone ? { width: 874, height: 402 } : ipad ? { width: 1194, height: 834 } : { width: 1520, height: 800 }, hasTouch: ipad, reducedMotion: "reduce", extraHTTPHeaders: { referer: "https://wordnerd235.github.io/Playnes/" } });
  await c.route(/tile\.googleapis\.com/, (r) => { const u = new URL(r.request().url()); u.searchParams.delete("key"); r.continue({ url: u.toString() }); });
  await c.addInitScript(({ etc, detail }) => {
    localStorage.setItem("playnes-test3.seeded", "1"); localStorage.setItem("playnes-test3.settings.v1", JSON.stringify({ world: "google", googleKey: "from-network", mapDetail: detail, perfStats: false, clouds: false }));
    if (!etc) { const G = WebGL2RenderingContext.prototype, g = G.getExtension, l = G.getSupportedExtensions; const no = (n) => /compressed_texture_(etc|astc)/.test(n); G.getExtension = function (n) { return no(n) ? null : g.call(this, n); }; G.getSupportedExtensions = function () { return l.call(this).filter((n) => !no(n)); }; }
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => (etc ? 5 : 0) });
  }, { etc: +etc, detail: +(detail || 3) });
  const p = await c.newPage(); p.setDefaultTimeout(100000); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 160)));
  await p.goto(base + (query || "?tier=low")); await p.click(".big-go", { force: true }); await p.waitForSelector(".home-grid");
  await p.evaluate(() => { const x = window.playnes.progress; x.tourDone = x.heliTourDone = true; x.unlockAll = true; x.selectedPlane = "challenger3500"; window.playnes.freeSave = null; window.playnes.startMission({ kind: "sandbox", airport: "TRI" }); const iv = setInterval(() => { const w = window.playnes.world; if (w && w.engine && w.engine.onFrameTime && !w.__o) { w.__o = w.engine.onFrameTime; w.engine.onFrameTime = () => {}; clearInterval(iv); } }, 5); });
  await p.waitForFunction(() => window.playnes.flight && window.playnes.flight.freeReady);
  await p.evaluate(([turn, GOV]) => { const w = window.playnes.world; w.engine.setAutoResolution(false); if (GOV) { let k = 0; w.engine.onFrameTime = () => { k++; w.__o(k % 97 < 6 ? 34 : 19.5); }; } w.engine.scene.traverse((o) => { if (o.tilesRenderer) window.__t = o.tilesRenderer; }); w.engine.setResolutionScale(0.12, true);
    const s = window.playnes.flight.s; Object.assign(s, { lat: 36.40, lon: -82.42, alt: 783, onGround: false, speed: 174, heading: 330, pitch: 1, bank: 0, vs: 0, gearDown: false, flaps: 0 }); window.playnes.controls.setThrottle?.(0.5, false);
    const R = w.engine.renderer, own = R.render.bind(R); R.render = (sc, cam) => { if (sc.children.length < 60 && !sc.isScene) return own(sc, cam); const t = R.getRenderTarget(); if (t && t.width === 1) return own(sc, cam); sc.updateMatrixWorld?.(); cam.updateMatrixWorld?.(); };
    if (w.engine.composer) w.engine.composer.render = () => {};
    let last = performance.now(), hd = 330; const t0 = last;
    window.__iv = setInterval(() => { const n = performance.now(), dt = (n - last) / 1000; last = n; if (turn && (n - t0) % 24000 > 14000 && (n - t0) % 24000 < 20000) hd = (hd + turn * dt) % 360; const q = (n - t0) / 1000; s.alt = 783 + 12 * Math.sin(q / 5); s.vs = 0; s.bank = 6 * Math.cos(q / 3.5); s.heading = hd + 7 * Math.sin(q / 3.5) + 0.6 * Math.sin(q * 1.7); s.speed = 174; s.pitch = 1; }, 8);
    window.__L = []; let f = performance.now();
    const ex = w.engine.renderer.getContext().getSupportedExtensions().filter((n) => /compressed/.test(n)); window.__ex = ex;
    const tick = () => { const n = performance.now(); window.__L.push([n - t0, n - f]); f = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    window.__sw = { add: 0, bands: [0,0,0,0], big: 0, back: 0, backFar: 0, most: 0, pop: 0, edge: 0, px: 0 };
    let prev = new Set(), gone = new Map();
    const fade = window.__t.plugins.find((x) => x.name === 'FADE_TILES_PLUGIN');
    window.__t.addEventListener('update-after', () => { const S = window.__sw, now = performance.now(), cur = new Set(window.__t.visibleTiles); let n = 0; const cam = w.engine.cam.position.clone().applyMatrix4(window.__t.group.matrixWorld.clone().invert());
      const seen = (x) => { for (let q = x.parent, i = 0; q && i < 4; q = q.parent, i++) if (prev.has(q)) return 'finer'; const st = [...(x.children || [])]; for (let i = 0; st.length && i < 60; i++) { const c = st.shift(); if (prev.has(c)) return 'coarser'; st.push(...(c.children || [])); } return 'edge'; };
      for (const x of cur) if (!prev.has(x)) { const k = seen(x); if (k === 'edge') { S.edge++; continue; } const d = x.engineData.boundingVolume.distanceToPoint(cam); n++; S.add++; S[k] = (S[k] || 0) + 1; S.bands[d < 1500 ? 0 : d < 5000 ? 1 : d < 15000 ? 2 : 3]++; const px = (k === 'finer' ? x.parent.geometricError : x.geometricError) / Math.max(d, 1) * 900; S.px += px; if (gone.has(x) && now - gone.get(x) < 15000) { S.back++; if (d > 5000) S.backFar++; } if (!fade?._fadeManager.isFading(x)) S.pop++; }
      for (const x of prev) if (!cur.has(x)) gone.set(x, now); if (gone.size > 5000) gone.clear(); S.most = Math.max(S.most, n); prev = cur; });
    // how fine is the ground right under and 500 m ahead: the drawn piece's error in metres
    
    window.__near = () => { const cam = w.engine.cam.position, up = cam.clone().normalize(); const inv = window.__t.group.matrixWorld.clone().invert(); const foot = cam.clone().addScaledVector(up, -230).applyMatrix4(inv); const near = [];
      for (const t of window.__t.visibleTiles) { const d = t.engineData.boundingVolume.distanceToPoint(foot); if (d < 400) near.push(t.geometricError); } near.sort((a, b) => a - b); return [near.length, near[Math.floor(near.length / 2)] ?? -1, near.at(-1) ?? -1]; };
  }, [+(turn || 0), true]);
  console.log('flying after', Math.round(process.uptime()), 's'); const tot = {}; const out = { push(o) { if (o.t > 20) for (const k of ['swaps','fin','coa','back','backFar','pop','edge']) tot[k] = (tot[k] || 0) + (o[k] || 0); if (o.t > 20) { tot.n = (tot.n || 0) + 1; tot.drawn = (tot.drawn || 0) + o.drawn; tot.det = (tot.det || 0) + o.det; tot.most = Math.max(tot.most || 0, o.most); tot.px = (tot.px || 0) + o.px; const b = o.bands.split('/').map(Number); tot.b = (tot.b || [0,0,0,0]).map((v, i) => v + b[i]); } console.log(Object.entries(o).map(([k, v]) => k + ' ' + v).join('  ')); } };
  for (let i = 0; i < +secs / 2; i++) { await p.waitForTimeout(2000); out.push(await p.evaluate(() => { const m = window.playnes.world.debug.mapNow(), L = window.__L.splice(0), d = L.map((x) => x[1]).sort((a, b) => a - b); return { t: Math.round(L.at(-1)[0] / 1000), fps: Math.round(1000 * L.length / d.reduce((a, b) => a + b, 0)), slow: +d.at(-1).toFixed(0), drawn: m.drawn, want: Math.round((window.__want?.() ?? 0)), mb: m.mb, dl: m.downloading, wait: m.parsing, q: m.queued, det: +m.detail.toFixed(1), goal: +m.goal.toFixed(1), fit: +m.fit.toFixed(2), ref: m.refused, blanks: m.blanks, ...(() => { const S = window.__sw; window.__sw = { add: 0, bands: [0,0,0,0], back: 0, backFar: 0, most: 0, pop: 0, edge: 0, px: 0 }; return { swaps: S.add, bands: S.bands.join("/"), fin: S.finer||0, coa: S.coarser||0, back: S.back, backFar: S.backFar, most: S.most, pop: S.pop, px: +(S.px / Math.max(1, S.add)).toFixed(1) }; })(), near: window.__near().map((v) => +v.toFixed(1)).join("/") }; })); }
  console.log('TOTAL', name, JSON.stringify({ ...tot, px: +(tot.px / tot.n).toFixed(1), drawn: Math.round(tot.drawn / tot.n), det: +(tot.det / tot.n).toFixed(1) }));
  /*x*/ console.log(name, JSON.stringify(await p.evaluate(() => window.__ex)));
  console.log(await p.evaluate(() => window.playnes.world.perfStats())); console.log("errors", [...new Set(errs)].slice(0, 5));
  await b.close();
})().catch((e) => { console.log("failed", e.message.slice(0, 300)); process.exit(1); });
