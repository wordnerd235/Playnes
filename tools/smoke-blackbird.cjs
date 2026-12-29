// Dev tool: the Blackbird (Test3 only): takeoff with the afterburners, the start at 80,000 feet and Mach 3
// (spikes back, nearly black sky, Mach number on the screen, a turn), and a landing with the parachute.
// Usage: node tools/smoke-blackbird.cjs <base-url> <out-dir>   (LOOKS=1: also pictures from other sides)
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
    console.log("ok   (the Blackbird is only in Test3)");
    await browser.close();
    return;
  }
  const start = async (high) => {
    await page.evaluate((high) => {
      const g = window.playnes;
      Object.assign(g.progress, { tourDone: true, heliTourDone: true, tiltTourDone: true, unlockAll: true, selectedPlane: "sr71" });
      g.settings.highStart = high;
      localStorage.setItem("playnes.freeSave.v1", "");
      g.freeSave = null;
      g.startMission({ kind: "sandbox", airport: "TRI" });
    }, high);
    await page.waitForFunction((high) => { const f = window.playnes.flight; return f && f.phase === "free" && !f.paused && f.s.onGround === !high; }, high, { timeout: 120000 });
  };
  const F = () => page.evaluate(() => { const f = window.playnes.flight, n = f.view.nodes, m = (k) => n[k]?.matrix; return { ac: f.ac.id, kt: f.s.speed / 0.514444, ft: f.s.alt / 0.3048, ground: f.s.onGround, bank: f.s.bank, chute: f.s.chute ?? 0, flaps: f.s.flaps, burners: [!!n.burnerL?.show, !!n.burnerR?.show], chuteSeen: !!n.chute?.show, spike: m("spikeL") ? f.view.originals.spikeL[14] - m("spikeL")[14] : null }; });
  const power = (v) => page.evaluate((v) => window.playnes.controls.setThrottle(v, false), v);
  const look = (yaw, pitch) => page.evaluate(([yaw, pitch]) => { const v = window.playnes.flight.view; v.lookYaw = yaw; v.lookPitch = pitch; }, [yaw, pitch]);
  const shot = async (n) => { await page.waitForTimeout(1200); await page.screenshot({ path: path.join(out, `blackbird-${n}.png`) }); };
  const until = (fn, ms = 120000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
  const looks = async (name) => {
    if (process.env.LOOKS) for (const [k, y, p] of [["a", 130, 6], ["b", -60, 8]]) { await look(y, p); await shot(`${name}-${k}`); }
    await look(0, 0);
  };
  await start(false);
  let f = await F();
  check(f.ac === "sr71" && f.ground && f.flaps === 0 && !f.chuteSeen && !f.burners[0], "parked: no flaps, no flames, no parachute");
  check(!(await page.isVisible("#hud-flaps")), "no flap lever on the screen");
  await shot("1-parked");
  await looks("1-parked");
  await page.evaluate(() => (window.playnes.flight.timeScale = 3));
  await power(1);
  check(await until(() => { const n = window.playnes.flight.view.nodes; return n.burnerL.show && n.burnerR.show; }), "both afterburners light");
  await page.keyboard.down("ArrowDown");
  check(await until(() => !window.playnes.flight.s.onGround), "takes off");
  f = await F();
  check(f.kt > 195 && f.kt < 260, `off the ground at ${f.kt.toFixed(0)} knots`);
  await page.keyboard.up("ArrowDown");
  await shot("2-takeoff");
  await looks("2-takeoff");

  await start(true);
  await until(() => window.playnes.flight.view.nodes.spikeL?.show !== undefined);
  await page.waitForTimeout(4000);
  f = await F();
  const machText = await page.textContent(".gauge-speed");
  check(f.ft > 76000 && /Mach (2\.9|3\.)/.test(machText), `starts at ${Math.round(f.ft)} ft, ${(/Mach [\d.]+/.exec(machText) ?? ["no Mach number"])[0]}`);
  check(f.spike !== null && Math.abs(f.spike) > 0.4, `spikes slid back ${f.spike?.toFixed(2)} m`);
  await shot("3-high");
  await looks("3-high");
  await page.evaluate(() => window.playnes.flight.view.mode = "cockpit");
  await shot("4-cockpit");
  await page.evaluate(() => window.playnes.flight.view.mode = "chase");
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(9000);
  f = await F();
  check(f.bank > 20 && f.bank < 47, `turns with ${f.bank.toFixed(0)} degrees of bank`);
  await page.keyboard.up("ArrowRight");

  // Put it on the runway at landing speed: the parachute stops it.
  await start(false);
  await page.evaluate(() => { const f = window.playnes.flight; f.timeScale = 1; f.s.speed = 150 * 0.514444; f.arrival = null; window.playnes.controls.setThrottle(0, false); });
  check(await until(() => { const f = window.playnes.flight; return f.s.chute > 0.9 && f.view.nodes.chute.show; }), "parachute out");
  await look(25, 6);
  await page.screenshot({ path: path.join(out, "blackbird-5-chute.png") });
  await look(0, 0);
  check(await until(() => { const f = window.playnes.flight; return f.s.chute === -1 && !f.view.nodes.chute.show; }), "and let go again before it stops");
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
