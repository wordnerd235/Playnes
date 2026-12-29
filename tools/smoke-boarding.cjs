// Dev tool: up the ramp from outside, as a player does: starting outside, straight on and from either side, then into the
// hold and out again; and the engine heard all the while. (Owner, 29 Dec 2026: nobody could get into the Osprey's troop bay,
// and starting outside was silent.) Only walking OUT had been tried before.
// Usage: node tools/smoke-boarding.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const [base, out] = process.argv.slice(2), browser = await chromium.launch();
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const errors = [];
  for (const id of process.env.NEXT ? ["v22", "ch47"] : ["ch47"]) {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: "reduce" });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "?tier=low");
    await page.click(".big-go");
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((id) => {
      const g = window.playnes;
      Object.assign(g.progress, { tourDone: true, heliTourDone: true, tiltTourDone: true, unlockAll: true, selectedPlane: id });
      g.settings.walkStart = true;
      g.freeSave = null;
      g.startMission({ kind: "sandbox", airport: "TRI" });
    }, id);
    await page.waitForFunction(() => window.playnes.flight?.walker, null, { timeout: 90000 });
    await page.waitForTimeout(1500);
    const eng = () => page.evaluate(() => { const a = window.playnes.audio; return [a.engineRunning, a.levelWas]; });
    let e = await eng();
    check(e[0] && e[1] > 0.1 && e[1] < 0.9, `${id}: the engine is heard from outside (level ${e[1].toFixed(2)})`);
    await page.evaluate(() => { const f = window.playnes.flight; f.view.setDoor(true); });
    await page.waitForFunction(() => window.playnes.flight.view.door > 0.98, null, { timeout: 30000 });
    for (const [name, x] of [["straight on", 0], ["from its left", 1.1], ["from its right", -1.1]]) {
      // On foot 5 m behind the ramp's foot, a little to one side, heading for the middle of the hold as a player would.
      await page.evaluate((x) => {
        const w = window.playnes.flight.walker, r = w.link.cabin.ramp, at = w.fromPlayne(x, r.foot[0] - 5);
        if (w.where !== "ground") { w.where = "ground"; w.heading = w.yaw = 0; }
        w.lat = at.lat; w.lon = at.lon; w.h = w.playne.alt; w.vel = { e: 0, n: 0 };
        w.view = "third";
        w.heading = w.yaw = (w.playne.heading + (Math.atan2(x, 5) * 180) / Math.PI + 360) % 360;
      }, x);
      await page.waitForTimeout(500);
      await page.keyboard.down("w");
      const inHold = await page.waitForFunction(() => { const w = window.playnes.flight.walker, r = w.link.cabin.ramp; return w.where === "cabin" && w.local[2] > r.top[0] + 0.4; }, null, { timeout: 25000 }).then(() => true, () => false);
      await page.keyboard.up("w");
      const at = await page.evaluate(() => { const w = window.playnes.flight.walker; return [w.where, ...w.local.map((v) => +v.toFixed(2)), ...Object.values(w.toPlayne(w.lat, w.lon)).map((v) => +v.toFixed(2))].join(" "); });
      check(inHold, `${id}: up the ramp into the hold, ${name} (${at})`);
      await page.screenshot({ path: path.join(out, `boarding-${id}-${x}.png`) });
    }
    e = await eng();
    check(e[0] && e[1] > 0.4, `${id}: the engine is heard in the hold (level ${e[1].toFixed(2)})`);
    await page.close();
  }
  check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(" | ")}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
