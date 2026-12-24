// Browser check: the speed test always flies the same way (F-16, midday, in the cockpit seat on the runway, no names,
// wind or numbers), whatever was last picked, and quitting it in the middle stops it at once and leaves the player in peace.
// Runs on the cartoon map dressed up as Google's (no map opening is used).
// Usage: node tools/smoke-speedtest.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.playnes, s = g.settings, w = g.world;
    g.progress.tourDone = true;
    g.progress.heliTourDone = false;
    g.progress.selectedPlane = "ch47";
    Object.assign(s, { walkStart: true, timeOfDay: "sunset", airTemp: "hot", wind: "strong", heavy: true, placeNames: true, perfStats: true, realControls: true });
    w.engine.timeOfDay = "sunset";
    Object.defineProperty(w, "kind", { value: "google", configurable: true });
    w.benchmark ??= () => {};
    w.tune ??= () => {};
    const go = g.startMission.bind(g); // (the cartoon map has no LaGuardia)
    g.startMission = (m) => go({ ...m, airport: "TRI" });
    g.runSpeedTest();
  });
  const flying = () => page.waitForFunction(() => window.playnes.flight && window.playnes.speedTestFrame && /Loading|Test/.test(document.querySelector(".speed-test-status")?.textContent ?? ""), null, { timeout: 70000 });
  await flying();
  await page.waitForTimeout(3000);
  const st = await page.evaluate(() => { const g = window.playnes, f = g.flight, d = f.d; return { plane: d.aircraft.id, out: !!f.walker || d.walkStart, day: g.world.engine.timeOfDay, air: d.airTemp, wind: d.wind, heavy: d.heavy, real: d.realControls, numbers: !!g.perfEl }; });
  check(st.plane === "f16", `always the F-16 (${st.plane})`);
  check(!st.out, "sitting in it, not outside");
  check(st.day === "midday" && st.air === "normal" && st.wind === "off" && !st.heavy && !st.real, `a calm midday, plain controls (${JSON.stringify(st)})`);
  check(!st.numbers, "no performance numbers over it");
  await page.screenshot({ path: path.join(out, "speedtest-1.png") });

  // Quit in the middle, and start a flight straight away.
  await page.evaluate(() => { const g = window.playnes; g.endFlight(); g.screens.hangar(); });
  await page.waitForFunction(() => !window.playnes.speedTesting, null, { timeout: 2500 }).catch(() => {});
  const q = await page.evaluate(() => { const g = window.playnes; return { note: !!document.querySelector(".speed-test-status"), testing: g.speedTesting, day: g.world.engine.timeOfDay, home: !!document.querySelector(".home-grid"), picked: g.progress.selectedPlane, walk: g.settings.walkStart }; });
  check(!q.note && !q.testing, "quit: the test's line is gone within a moment");
  check(!q.home, "and you stay on the screen you went to");
  check(q.day === "sunset" && q.picked === "ch47" && q.walk, `your own choices are as you left them (${JSON.stringify(q)})`);
  await page.evaluate(() => { const g = window.playnes; g.settings.walkStart = false; g.progress.selectedPlane = "c172"; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight?.freeReady, null, { timeout: 120000 });
  await page.waitForTimeout(12000);
  check(await page.evaluate(() => !!window.playnes.flight && window.playnes.flight.d.aircraft.id === "c172"), "a flight started afterwards is left alone");
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
