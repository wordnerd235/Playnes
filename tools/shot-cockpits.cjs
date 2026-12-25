// Dev tool: what the pilot sees in every cockpit, in the real game (parked, then banked in the air).
// Usage: node tools/shot-cockpits.cjs <base-url> <out-dir> [plane ...]      SCALE=2 for sharp pictures
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out, ...planes] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: +(process.env.SCALE ?? 1), reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  for (const plane of planes) {
    await page.evaluate(([plane, day]) => {
      const g = window.playnes;
      g.freeSave = null;
      g.settings.timeOfDay = day;
      g.settings.walkStart = false;
      g.progress.tourDone = g.progress.heliTourDone = true;
      if (!g.progress.planes.includes(plane)) g.progress.planes.push(plane);
      g.progress.selectedPlane = plane;
      g.startMission({ kind: "sandbox", airport: "TRI" });
    }, [plane, process.env.DAY ?? "midday"]);
    await page.waitForFunction(() => window.playnes.flight?.freeReady, null, { timeout: 90000 });
    await page.addStyleTag({ content: ".hud, .hud * { visibility: hidden !important }" });
    await page.evaluate(() => (window.playnes.flight.view.mode = "cockpit"));
    await page.waitForTimeout(3500);
    await page.screenshot({ path: path.join(out, `${plane}-ground.png`) });
    if (process.env.AIR) {
      await page.evaluate(() => { const f = window.playnes.flight; Object.assign(f.s, { onGround: false, alt: f.s.alt + 900, speed: f.p.vclimb, gearDown: false, flaps: 0, bank: 20, pitch: 4 }); });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(out, `${plane}-air.png`) });
    }
    const mode = await page.evaluate(() => { const f = window.playnes.flight; return [f.view.mode, !!f.walker, f.s.bank.toFixed(0)].join(" "); });
    await page.evaluate(() => window.playnes.endFlight());
    await page.waitForTimeout(500);
    console.log(plane, mode);
  }
  await browser.close();
})();
