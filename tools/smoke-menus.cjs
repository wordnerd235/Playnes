// Browser check: menus with a (pretend) controller. In the hangar, going down and back up shows the top row
// in full below the title bar. In Free Flight, "Pick on the map" opens a map: the cross picks an airport,
// X starts there; B goes back; a tap on an airport works too.
// Usage: node tools/smoke-menus.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const { mkdirSync } = require("fs");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  let failed = false;
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) failed = true;
  };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce", hasTouch: true });
  await ctx.addInitScript(() => {
    window.__pad = { connected: true, mapping: "standard", id: "test", index: 0, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.__pad];
  });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  const press = async (i) => {
    const hold = (on) => page.evaluate(([i, on]) => new Promise((ok) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; let n = 0; const f = () => (++n > 2 ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), [i, on]);
    await hold(true);
    await hold(false);
  };
  const DOWN = 13, UP = 12, A = 0, B = 1, X = 2;
  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid");
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = g.progress.unlockAll = true; g.freeSave = null; document.querySelector(".home-card.hangar").click(); });
  await page.waitForSelector(".hangar-grid");
  for (let i = 0; i < 7; i++) await press(DOWN);
  const low = await page.evaluate(() => document.querySelector(".screens").scrollTop);
  let clear = true;
  for (let i = 0; i < 7; i++) {
    await press(UP);
    clear &&= await page.evaluate(() => { const f = document.querySelector(".pad-focus"), bar = document.querySelector(".topbar"); return !f || bar.contains(f) || f.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom - 1; });
  }
  const top = await page.evaluate(() => ({ bar: document.querySelector(".topbar").getBoundingClientRect().bottom, card: document.querySelector(".hangar-grid > *").getBoundingClientRect().top, page: [document.documentElement.scrollTop, document.body.scrollTop, document.getElementById("app").scrollTop] }));
  check(low > 200 && clear, `hangar: every card picked on the way up is clear of the title bar (went down ${Math.round(low)} px)`);
  check(top.card >= top.bar && top.page.every((v) => v === 0), "hangar: back up, the top row shows in full");
  await page.screenshot({ path: path.join(out, "1-hangar-top.png") });

  // The map to pick a start.
  await page.evaluate(() => { window.playnes.screens.freeFlight(); });
  await page.waitForSelector(".airport-map-btn");
  await page.screenshot({ path: path.join(out, "2-free-flight.png") });
  await page.evaluate(() => document.querySelector(".airport-map-btn").click());
  await page.waitForSelector(".bigmap.picking:not([hidden]) .bigmap-airport");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, "3-map.png") });
  const n = await page.evaluate(() => document.querySelectorAll(".bigmap.picking .bigmap-airport").length);
  check(n > 5, `the map shows airports (${n})`);
  await press(B);
  check(await page.evaluate(() => document.querySelector(".bigmap.picking").hidden && !!document.querySelector(".free-pick")), "B goes back to the list");
  await page.evaluate(() => document.querySelector(".airport-map-btn").click());
  const moved = await page.evaluate(async () => { const at = () => document.querySelector(".bigmap.picking .bigmap-airport.here")?.getBoundingClientRect().left; const a = at(); window.__pad.axes[0] = 1; for (let i = 0; i < 50 && a === at(); i++) await new Promise((r) => setTimeout(r, 100)); window.__pad.axes[0] = 0; await new Promise((r) => setTimeout(r, 200)); return a !== at(); }); // (up to 5 s: a slow computer draws the Cesium map once or twice a second)
  check(moved, "the left stick moves the map");
  // Tap an airport that isn't the one you're at.
  const code = await page.evaluate(() => { const q = [...document.querySelectorAll(".bigmap.picking .bigmap-airport:not(.here)")].find((b) => { const r = b.getBoundingClientRect(); return r.left > 100 && r.left < 900 && r.top > 150 && r.top < 650; }); q.click(); return q.querySelector(".ap-code").textContent; });
  const info = await page.evaluate(() => [document.querySelector(".bigmap.picking .bigmap-info-text").textContent, document.querySelector(".bigmap.picking .bigmap-go").textContent]);
  check(info[1].includes(`Start at ${code}`), `picked: ${info.join(" | ")}`);
  await page.screenshot({ path: path.join(out, "4-picked.png") });
  await press(X);
  await page.waitForFunction(() => !!window.playnes.flight);
  const at = await page.evaluate(() => [window.playnes.flight.dep?.airport.code ?? window.playnes.flight.mission.airport, document.querySelector(".bigmap.picking").hidden, window.playnes.controls.mapPad.el !== document.querySelector(".bigmap.picking")]);
  check(at[0] === code && at[1] && at[2], `X starts the flight there (${at[0]}), and the map is away`);
  console.log(errors.length ? `FAIL page errors: ${errors.slice(0, 3).join(" | ")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => {
  console.log("FAIL", e.message.slice(0, 400));
  process.exit(1);
});
