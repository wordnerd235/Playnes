// Browser check: the engines go quiet behind the cards after a landing, and come back when you carry on.
// Usage: node tools/smoke-landsound.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => { const p = window.playnes.progress; p.tourDone = p.heliTourDone = true; });
  const level = () => page.evaluate(() => { const a = window.playnes.audio; return [a.ctx.state, a.engineBus.gain.value, !!a.engine]; });
  for (const plane of ["c172", "ch47"]) {
    await page.evaluate((id) => { const g = window.playnes; g.progress.selectedPlane = id; g.startMission({ kind: "sandbox", airport: "TRI" }); }, plane);
    await page.waitForFunction(() => window.playnes.flight?.freeReady && window.playnes.screens.root.hidden, null, { timeout: 60000 });
    await page.waitForTimeout(1000);
    const a = await level();
    check(a[0] === "running" && a[1] > 0.95 && a[2], `${plane}: engines heard on the runway (${a})`);
    // As if just landed here: stopped on the runway, the welcome card comes up.
    await page.evaluate(() => { const f = window.playnes.flight, r = f.allRunways.find((x) => x.airport.code === "TRI"); f.s.speed = 0; f.arrival = { airport: r.airport, runway: r }; });
    await page.waitForSelector(".pause-overlay.arrival", { timeout: 20000 });
    await page.waitForTimeout(3000);
    const b = await level();
    check(b[1] < 0.02, `${plane}: quiet behind the welcome card (${b[1].toFixed(3)})`);
    if (plane === "c172") await page.screenshot({ path: path.join(out, "landsound-1.png") });
    await page.click(`.arrival button[data-a="${plane === "c172" ? "stay" : "again"}"]`);
    await page.waitForTimeout(1500);
    const c = await level();
    check(c[1] > 0.95 && c[2], `${plane}: back when you carry on (${c[1].toFixed(3)})`);
    await page.evaluate(() => { const g = window.playnes; g.endFlight(); g.screens.home(); });
  }
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
