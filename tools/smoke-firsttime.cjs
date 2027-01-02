// Nothing is built for the first time by being drawn in flight (Test3). A graphics chip builds a shader the first time
// something is drawn with it, and everything stands still meanwhile: on the owner's iPad "total frame loss for about 2 seconds",
// twice, in the stunt biplane (2 Jan 2027). Whatever turns up in flight must go through the engine's `prebuild` and stay
// hidden until that's done. Flies with smoke, the other views, the stunts' list and the step down to the lower look.
const { chromium } = require("playwright");
const [base, out = ".", plane = "s2b"] = process.argv.slice(2), fs = require("fs");
(async () => {
  if (!process.env.NEXT) return console.log("ok   (only for Test3)");
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const c = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true, reducedMotion: "reduce" });
  await c.addInitScript(() => {
    localStorage.setItem("playnes-test3.seeded", "1");
    localStorage.setItem("playnes-test3.settings.v1", JSON.stringify({ world: "basic", mapDetail: 4, clouds: true }));
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
    const G = WebGL2RenderingContext.prototype, src = new WeakMap(), sh = new WeakMap(), L = (window.__built = []);
    const before = (n, f) => { const o = G[n]; G[n] = function (...a) { f(a); return o.apply(this, a); }; };
    before("shaderSource", (a) => src.set(a[0], a[1]));
    before("attachShader", (a) => (sh.get(a[0]) ?? sh.set(a[0], []).get(a[0])).push(src.get(a[1]) ?? ""));
    before("linkProgram", (a) => { const s = (sh.get(a[0]) ?? []).join("\n"); L.push({ t: performance.now(), name: /#define SHADER_NAME (\S*)/.exec(s)?.[1] || "?", size: s.length, ahead: !!window.__ahead, during: window.__now, hint: ["uDrift", "iLift", "USE_SKINNING"].filter((x) => s.includes("#define " + x) || (x[0] !== "U" && s.includes(x))).join("+") }); });
  });
  const p = await c.newPage(), errs = [];
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base);
  await p.waitForSelector(".big-go");
  await p.evaluate(() => document.querySelector(".big-go").click());
  await p.waitForSelector(".home-grid");
  await p.evaluate((plane) => {
    const g = window.playnes, x = g.progress;
    x.tourDone = x.stuntTourDone = x.heliTourDone = x.unlockAll = true;
    x.selectedPlane = plane;
    g.settings.walkStart = false;
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
    // (Small pictures: this machine has no graphics chip. And built ahead, or by drawing?)
    const iv = setInterval(() => {
      const e = g.world?.engine;
      if (!e?.renderer || e.__told) return;
      e.__told = true;
      clearInterval(iv);
      const own = e.renderer.compileAsync.bind(e.renderer);
      e.renderer.compileAsync = (...a) => { window.__ahead = true; try { return own(...a); } finally { window.__ahead = false; } };
      e.setAutoResolution(false);
      e.setResolutionScale(0.12, true);
    }, 5);
  }, plane);
  await p.waitForFunction(() => window.playnes.flight?.freeReady, null, { polling: 30 });
  const t0 = await p.evaluate(() => { window.playnes.controls.setThrottle(1, false); window.__now = "takeoff"; return performance.now(); });
  const go = async (name, js, ms) => { await p.evaluate(([n, js]) => { window.__now = n; new Function("g", "f", "e", js)(window.playnes, window.playnes.flight, window.playnes.world.engine); }, [name, js]); await p.waitForTimeout(ms); };
  await p.waitForFunction(() => window.playnes.flight.view.seatActor?.model?.show, null, { polling: 100 });
  await p.waitForTimeout(2500);
  const smoke = plane === "s2b";
  if (smoke) { await go("smoke", "f.stunt.toggleSmoke()", 3000); await p.screenshot({ path: `${out}/firsttime-smoke.png` }); }
  const puffs = smoke ? await p.evaluate(() => window.playnes.flight.stunt.smoke.trail.mesh.visible) : true;
  await go("stepped down", "e.stepDown()", 5000);
  const tier = await p.evaluate(() => window.playnes.world.engine._tier);
  await go("back up", "e.setTier('medium')", 2000);
  const all = await p.evaluate(() => window.__built), late = all.filter((x) => x.t > t0 && !x.ahead);
  const seen = {}, twice = all.filter((x) => /Clouds|^Shadow/.test(x.name) && (seen[x.name] = (seen[x.name] ?? 0) + 1) > 1).map((x) => x.name);
  const ok = { "nothing built by drawing it in flight": !late.length, "the clouds' shaders built once": !twice.length, "the smoke shows": puffs, "the lower look came": tier === "low", "no errors": !errs.length };
  console.log(JSON.stringify({ ok, late: late.map((x) => `${x.during}: ${x.name} ${x.size} ${x.hint}`), twice, ahead: all.filter((x) => x.t > t0 && x.ahead).map((x) => `${x.during}: ${x.name} ${x.size} ${x.hint}`), errs: errs.slice(0, 4) }, null, 1));
  fs.writeFileSync(`${out}/firsttime.json`, JSON.stringify(all));
  await b.close();
  const bad = Object.entries(ok).filter(([, v]) => !v).map(([k]) => k);
  console.log(bad.length ? "FAIL " + bad.join("; ") : "ok");
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
