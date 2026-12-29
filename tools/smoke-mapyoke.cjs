// Dev tool: the yoke still works after the map (iPhone, real touches): map opened and closed by a tap, with a thumb left on
// the yoke, after picking an airport, after leaving the game with a finger down; and at the edge of the map.
// (Owner, 29 Dec 2026, iPhone, Blackbird: "using the map while flying deactivated my yoke entirely".)
// Usage: node tools/smoke-mapyoke.cjs <base-url> <out-dir>
const { chromium, devices } = require("playwright");
const path = require("path");
(async () => {
  const [base, out] = process.argv.slice(2), b = await chromium.launch(), id = process.env.NEXT ? "sr71" : "phenom300";
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const ctx = await b.newContext({ ...devices["iPhone 13 landscape"], deviceScaleFactor: 1, reducedMotion: "reduce" }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  const c = await ctx.newCDPSession(p), T = (type, pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
  await p.goto(base + "?tier=low");
  // (Tapped again until it takes: with a live map behind the menu the first tap can come too early here.)
  for (let i = 0; i < 12 && !(await p.locator(".home-grid").isVisible()); i++) {
    await p.evaluate(() => document.querySelector(".big-go")?.click());
    await p.waitForTimeout(5000);
  }
  await p.waitForSelector(".home-grid", { timeout: 20000 });
  await p.evaluate((id) => {
    const g = window.playnes;
    Object.assign(g.progress, { tourDone: true, heliTourDone: true, tiltTourDone: true, unlockAll: true, selectedPlane: id });
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
  }, id);
  await p.waitForFunction(() => window.playnes.flight?.freeReady && window.playnes.screens.root.hidden, null, { timeout: 90000 });
  await p.evaluate(() => { const g = window.playnes, f = g.flight; f.s.onGround = false; f.s.alt += 2500; f.s.speed = 190; f.s.gearDown = false; f.gearCmd = false; g.controls.setThrottle(0.6, false); });
  const at = (sel) => p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  const st = () => p.evaluate(() => { const g = window.playnes, f = g.flight; return { map: f.d.hud.bigMapOpen, ap: !!f.autopilot, roll: g.controls.state.roll, bank: f.s.bank }; });
  const Y = await at(".yoke"), M = await at(".minimap");
  const steer = async (label) => {
    const before = await st();
    await T("touchStart", [{ x: Y.x, y: Y.y, id: 9 }]);
    await T("touchMove", [{ x: Y.x + 45, y: Y.y, id: 9 }]);
    const ok = await p.waitForFunction((b0) => { const g = window.playnes; return g.controls.state.roll > 0.4 && g.flight.s.bank > b0 + 3; }, before.bank, { timeout: 8000 }).then(() => true, () => false);
    const s = await st();
    await T("touchEnd", []);
    check(ok && !s.map && !s.ap, `${label}: the yoke turns it (roll ${s.roll.toFixed(2)}, bank ${before.bank.toFixed(0)} to ${s.bank.toFixed(0)}${s.map ? ", MAP STILL OPEN" : ""}${s.ap ? ", AUTOPILOT ON" : ""})`);
    await p.evaluate(() => { window.playnes.flight.s.bank = 0; });
    await p.waitForTimeout(300);
  };
  const tap = async (sel) => { const k = await at(sel); await p.touchscreen.tap(k.x, k.y); await p.waitForTimeout(500); };
  await steer("before");
  await p.touchscreen.tap(M.x, M.y);
  await p.waitForTimeout(700);
  check((await st()).map, "a tap opens the map");
  await tap(".bigmap-close");
  await steer("map opened and closed");
  // A thumb left on the yoke all the while: the other hand opens the map and closes it.
  const thumb = { x: Y.x + 30, y: Y.y, id: 1 }, C0 = async () => at(".bigmap-close");
  await T("touchStart", [{ ...thumb, x: Y.x }]);
  await T("touchMove", [thumb]);
  await T("touchStart", [thumb, { x: M.x, y: M.y, id: 2 }]);
  await T("touchEnd", [{ x: M.x, y: M.y, id: 2 }]); // (the finger that lifts)
  await p.waitForTimeout(700);
  let s = await st();
  check(s.map && Math.abs(s.roll) < 0.05, `the map takes the yoke out of the thumb (map ${s.map}, roll ${s.roll.toFixed(2)})`);
  const k = await C0();
  await T("touchStart", [thumb, { x: k.x, y: k.y, id: 3 }]);
  await T("touchEnd", [{ x: k.x, y: k.y, id: 3 }]);
  await p.waitForTimeout(500);
  s = await st();
  check(!s.map && !s.ap, "\"Back to flying\" works with the thumb still down");
  await T("touchEnd", []);
  await steer("after the thumb");
  // Leaving the game with a finger down, and no word that it went.
  await T("touchStart", [{ x: Y.x, y: Y.y, id: 1 }]);
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await T("touchEnd", []);
  await p.evaluate(() => { const g = window.playnes; if (g.flight.paused) document.querySelector(".pause-card .btn.primary, .btn.resume")?.click(); });
  await p.waitForTimeout(700);
  await steer("after leaving the game");
  // The edge of the map: it turns back, says so, and goes the way the yoke is turned.
  await p.evaluate(() => { const f = window.playnes.flight; Object.assign(f.s, { heading: 270, bank: 0, lat: 35.2, lon: -85.6 }); });
  await p.waitForFunction(() => window.playnes.flight.edgeActive, null, { timeout: 15000 }).then(() => true, () => false);
  await T("touchStart", [{ x: Y.x, y: Y.y, id: 9 }]);
  for (const [dir, dx] of [["left", -45], ["right", 45]]) {
    await T("touchMove", [{ x: Y.x + dx, y: Y.y, id: 9 }]);
    const ok = await p.waitForFunction((sg) => { const f = window.playnes.flight; return !f.edgeActive || f.s.bank * sg > 10; }, Math.sign(dx), { timeout: 12000 }).then(() => true, () => false);
    check(ok, `at the edge, yoke ${dir}: it turns ${dir} (${JSON.stringify(await p.evaluate(() => { const f = window.playnes.flight; return [f.edgeActive, Math.round(f.s.bank), Math.round(f.s.heading)]; }))})`);
  }
  await p.screenshot({ path: path.join(out, "mapyoke-edge.png") });
  await T("touchEnd", []);
  check(errs.length === 0, `no page errors ${errs.slice(0, 3).join(" | ")}`);
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
