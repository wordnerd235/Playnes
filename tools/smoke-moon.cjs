// Browser check: at night by the real clock the Moon stands in the sky where it really is, with its phase; and the
// light on the map is the same with and without it (owner, 26 Dec 2026). Day and Sunset have none.
// Usage: node tools/smoke-moon.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => /patch didn't apply|shader error/i.test(m.text()) && errors.push(m.text().slice(0, 200)));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  // 26 Dec 2026, 04:00 UTC: two days after full moon, 11 pm in Tennessee.
  await page.addInitScript(() => { const n = Date.now.bind(Date), t0 = n(); Date.now = () => Date.UTC(2026, 11, 26, 4) + (n() - t0); });
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = true; g.settings.walkStart = false; g.settings.timeOfDay = "now"; g.world.engine.timeOfDay = "now"; g.progress.selectedPlane = "c172"; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight?.freeReady, null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  const read = () => page.evaluate(() => {
    const e = window.playnes.world.engine, a = e.sky.aerial, m = a.moonDirection, s = e.sky.sunDirection, p = e.camera.position, n = Math.hypot(p.x, p.y, p.z);
    return { up: (Math.asin((m.x * p.x + m.y * p.y + m.z * p.z) / n) * 180) / Math.PI, fromSun: (Math.acos(m.x * s.x + m.y * s.y + m.z * s.z) * 180) / Math.PI, disc: a.uniforms.get("playneMoonLight").value, ground: [e.bright.x, e.bright.y, e.bright.z] };
  });
  const night = await read();
  check(night.disc > 0.1 && night.up > 30 && night.fromSun > 140, `the Moon is up, nearly full (${JSON.stringify(night)})`);
  await page.evaluate(() => { const e = window.playnes.world.engine; e.sky.realMoon = e.sky.setMoon; e.sky.setMoon = () => e.sky.realMoon.call(e.sky, null, null, 0); });
  await page.waitForTimeout(3000);
  const without = await read();
  check(without.disc === 0 && night.ground.every((v, i) => Math.abs(v - without.ground[i]) < 1e-6), `the map is lit the same without it (${without.ground})`);
  // Free Flight's Night: dark, the Moon nearly full and low enough for the view behind the playne.
  await page.evaluate(() => { const e = window.playnes.world.engine; e.sky.setMoon = e.sky.realMoon; e.timeOfDay = "night"; });
  await page.waitForTimeout(3000);
  const n2 = await read();
  check(n2.disc > 0.1 && n2.up > 8 && n2.up < 14 && n2.fromSun > 140, `Night: the Moon low in the sky, nearly full (${JSON.stringify(n2)})`);
  await page.evaluate(() => { const e = window.playnes.world.engine; e.timeOfDay = "midday"; });
  await page.waitForTimeout(3000);
  check((await read()).disc === 0, "none at Day");
  await page.screenshot({ path: path.join(out, "moon.png") });
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
