// Dev tool: the Osprey (Test3 only) from lift-off to landing: hover, rotors forward with the lever on screen,
// flying as a playne, rotors up again, down on its wheels, and the ramp to walk out.
// Usage: node tools/smoke-osprey.cjs <base-url> <out-dir>   (LOOKS=1: also pictures from every side)
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce", hasTouch: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
    if (!ok) failed = true;
  };
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  if (!process.env.NEXT) {
    console.log("ok   (the Osprey is only in Test3)");
    await browser.close();
    return;
  }
  await page.evaluate(() => {
    const g = window.playnes;
    Object.assign(g.progress, { tourDone: true, heliTourDone: true, tiltTourDone: true, unlockAll: true, selectedPlane: "v22" });
    localStorage.setItem("playnes.freeSave.v1", "");
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
  });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free" && !window.playnes.flight.paused, null, { timeout: 120000 });
  const F = () => page.evaluate(() => { const f = window.playnes.flight; return { ac: f.ac.id, n: f.s.nacelle ?? null, flaps: f.s.flaps, kt: f.s.speed / 0.514444, agl: f.s.alt - f.groundHeightAt(f.s), ground: f.s.onGround, gear: f.s.gearDown, phase: f.phase }; });
  const power = (v) => page.evaluate((v) => window.playnes.controls.setThrottle(v, false), v);
  const look = (yaw, pitch) => page.evaluate(([yaw, pitch]) => { const v = window.playnes.flight.view; v.lookYaw = yaw; v.lookPitch = pitch; }, [yaw, pitch]);
  const shot = async (n) => { await page.waitForTimeout(1200); await page.screenshot({ path: path.join(out, `osprey-${n}.png`) }); };
  const until = (fn, ms = 120000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
  const looks = async (name) => {
    if (process.env.LOOKS) for (const [k, y, p] of [["a", 130, 6], ["b", -60, 8]]) { await look(y, p); await shot(`${name}-${k}`); }
    await look(0, 0);
  };
  const notch = async (i) => {
    const b = await page.locator(`#hud-flaps .flap-detent[data-n="${i}"]`).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  };
  let f = await F();
  check(f.ac === "v22" && f.flaps === 3 && f.ground, "parked with the rotors up");
  check(await page.isVisible("#hud-flaps") && await page.isVisible("#hud-gear") && (await page.textContent(".flap-title")) === "ROTORS", "rotor lever and wheels button on the screen");
  await shot("1-parked");
  await looks("1-parked");
  await page.evaluate(() => (window.playnes.flight.timeScale = 4));
  await power(0.95);
  check(await until(() => { const f = window.playnes.flight; return !f.s.onGround && f.s.alt - f.groundHeightAt(f.s) > 90; }), "lifts straight up");
  await power(0.5);
  await page.click("#hud-gear", { force: true });
  await page.waitForTimeout(1500);
  f = await F();
  check(f.kt < 5 && !f.gear, `hovers (${f.kt.toFixed(0)} kt), wheels up`);
  await shot("2-hover");
  await looks("2-hover");
  // Lever to the top: the rotors swing forward as it picks up speed.
  await power(0.8);
  await notch(0);
  await until(() => window.playnes.flight.s.nacelle < 55);
  await shot("3-tilting");
  await looks("3-tilting");
  check(await until(() => window.playnes.flight.s.nacelle < 1), "rotors forward");
  await page.waitForTimeout(6000);
  f = await F();
  check(f.kt > 130 && f.agl > 40, `flies as a playne (${f.kt.toFixed(0)} kt, ${f.agl.toFixed(0)} m up)`);
  check(!(await page.isVisible("#hud-slide")), "no slide buttons as a playne");
  await shot("4-playne");
  await looks("4-playne");
  if (process.env.LOOKS) {
    await page.evaluate(() => { window.playnes.flight.view.mode = "cockpit"; });
    await shot("5-cockpit");
    await look(0, -30);
    await shot("5-panel");
    await look(80, -8);
    await shot("5-side");
    await look(0, 0);
    await page.evaluate(() => { window.playnes.flight.view.mode = "chase"; });
  }
  // And back: rotors up, slow to a hover, wheels down (by hand: automatic gear is a setting, off), and down on them.
  await power(0.5);
  await notch(3);
  check(await until(() => window.playnes.flight.s.nacelle > 85), "rotors up again");
  await page.evaluate(() => (window.playnes.controls.state.pitch = 1));
  await page.keyboard.down("ArrowDown");
  check(await until(() => window.playnes.flight.s.speed < 6), "slows to a hover");
  await page.keyboard.up("ArrowDown");
  await power(0.25);
  // (Somewhere flat: the airport it came from.)
  await page.evaluate(() => { const g = window.playnes.flight, r = g.dep; Object.assign(g.s, { lat: r.end.lat, lon: r.end.lon }); g.s.alt = g.groundHeightAt(g.s) + 25; if (!g.s.gearDown) g.onControl("gear"); });
  check(await until(() => window.playnes.flight.s.onGround || window.playnes.flight.phase !== "free"), "comes down");
  f = await F();
  check(f.phase === "free" && f.ground && f.gear, "lands on its wheels");
  await power(0);
  await shot("6-landed");
  check(errors.length === 0, `no errors${errors.length ? `: ${errors[0]}` : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
