// Browser check: "Keep flying" in the playne picked in the hangar instead of the one the flight was saved in; and
// the second button on foot (a door and a seat both within reach).
// Usage: node tools/smoke-switch.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1180, height: 760 }, reducedMotion: "reduce", hasTouch: true })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const shot = (n) => page.screenshot({ path: path.join(out, `switch-${n}.png`) });

  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  // Saved in the G700 near the Tri-Cities; the F-16 picked since.
  await page.evaluate(() => {
    const g = window.playnes, p = g.progress;
    p.tourDone = p.heliTourDone = true;
    for (const id of ["f16", "g700"]) if (!p.planes.includes(id)) p.planes.push(id);
    p.selectedPlane = "f16";
    g.storeFreeSave({ v: 1, aircraft: "g700", airport: "TRI", worldKind: g.world.kind, refHeight: 460, lat: 36.6, lon: -82.6, alt: 3000, heading: 70, pitch: 3, bank: 20, gamma: 2, speed: 180, vs: 5, throttle: 0.7, flaps: 0, gearDown: false, onGround: false, navTarget: null, landedAt: null, savedAt: Date.now() });
    g.screens.freeFlight();
  });
  const words = await page.locator(".free-resume").innerText();
  check(/Keep flying[\s\S]*G700/.test(words) && /Switch to your F-16/.test(words), `both offered (${words.replace(/\s*\n+\s*/g, " / ")})`);
  await shot("1-card");
  await page.click(".free-resume-go.other");
  await until(() => window.playnes.flight && window.playnes.flight.freeReady);
  const now = () => page.evaluate(() => { const f = window.playnes.flight, s = f.s; return { ac: f.ac.id, lat: s.lat, lon: s.lon, alt: s.alt, speed: s.speed, bank: s.bank, heading: s.heading, paused: f.paused }; });
  const a = await now();
  check(a.ac === "f16" && Math.abs(a.lat - 36.6) < 0.02 && Math.abs(a.lon + 82.6) < 0.02 && Math.abs(a.alt - 3000) < 80, `the F-16, in the same place (${JSON.stringify(a)})`);
  if (a.paused) await page.evaluate(() => window.playnes.togglePause());
  await page.waitForTimeout(9000);
  const b = await now();
  check(Math.abs(b.alt - a.alt) < 120 && Math.abs(b.speed / a.speed - 1) < 0.15, `and flies on level (${JSON.stringify(b)})`);
  await shot("2-flying");

  // On foot by the Cessna's open door: climb in, or close it.
  await page.evaluate(() => { const g = window.playnes; g.progress.selectedPlane = "c172"; g.settings.walkStart = true; g.clearFreeSave(); g.startMission({ kind: "sandbox", airport: "TRI" }); });
  check(await until(() => window.playnes.flight?.ac.id === "c172" && window.playnes.flight.walker?.link && window.playnes.flight.walker.where === "ground"), "outside the Cessna");
  await page.evaluate(() => { const w = window.playnes.flight.walker, o = w.link.cabin.door.outside, p = w.fromPlayne(o[0], o[1]); w.lat = p.lat; w.lon = p.lon; });
  const labels = () => page.evaluate(() => [...document.querySelectorAll(".walk-btn.action")].filter((e) => !e.hidden).map((e) => e.textContent.trim()));
  await until(() => window.playnes.flight.walker.actionLabel() === "Open door");
  check((await labels()).join() === "Open door", `one button (${await labels()})`);
  await page.click(".walk-btn.action:not(.other)");
  await until(() => window.playnes.flight.view.door > 0.95);
  await page.waitForTimeout(400);
  check((await labels()).sort().join() === "Climb in,Close door", `two buttons (${await labels()})`);
  await shot("3-two-buttons");
  await page.click(".walk-btn.action.other");
  check(await until(() => window.playnes.flight.view.door === 0, null, 20000), "the door closes from outside");
  check((await page.evaluate(() => window.playnes.flight.walker.where)) === "ground", "still outside");
  await page.keyboard.press("e");
  await until(() => window.playnes.flight.view.door > 0.95);
  await page.keyboard.press("q");
  check(await until(() => window.playnes.flight.view.door === 0, null, 20000), "and with the keyboard (Q)");
  await browser.close();
  console.log(errors.length ? `page errors:\n${errors.join("\n")}` : "no page errors");
  if (failed || errors.length) process.exit(1);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 500)); process.exit(1); });
