// Browser check: the three flying options of 24 Dec 2026. Cold / hot air in the Free Flight setup, "weight in the
// controls" and "Chinook: rotor air" in the settings: all off to begin with, kept after a reload, and doing their job in the game.
// Usage: node tools/smoke-options.cjs <base-url> <out-dir>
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
  const shot = (n) => page.screenshot({ path: path.join(out, `options-${n}.png`) });
  const home = async () => {
    await page.goto(base);
    await page.click(".big-go");
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate(() => { const p = window.playnes.progress; p.tourDone = p.heliTourDone = true; p.unlockAll = true; });
  };
  const air = (name) => page.locator('.time-pick[aria-label="Air"] .time-pick-btn', { hasText: name });
  const picked = () => page.evaluate(() => document.querySelector('.time-pick[aria-label="Air"] .on')?.textContent);

  await home();
  const s0 = await page.evaluate(() => { const s = window.playnes.settings; return [s.heavy, s.rotorAir, s.autoGear, s.airTemp]; });
  check(JSON.stringify(s0) === '[false,false,false,"normal"]', `to begin with everything is as before (${JSON.stringify(s0)})`);
  await page.evaluate(() => window.playnes.screens.freeFlight());
  await page.waitForSelector(".free-options");
  check(/Normal/.test(await picked()), "Free Flight setup: Normal air is picked");
  await air("Hot").click();
  check(/Hot/.test(await picked()), "Hot can be picked");
  await page.waitForTimeout(500);
  await shot("1-setup");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => [...document.querySelectorAll(".free-options > *")].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }));
  check(wide, "the choices fit on a phone");
  await shot("2-setup-phone");
  await page.setViewportSize({ width: 1180, height: 820 });

  await page.evaluate(() => window.playnes.screens.parentCorner(() => window.playnes.screens.home()));
  for (const id of ["#set-heavy", "#set-rotorair", "#set-autogear"]) { check(!(await page.isChecked(id)), `${id} is off`); await page.check(id); }
  await page.locator("#set-heavy").scrollIntoViewIfNeeded();
  await shot("3-settings");
  await page.click(".parent-actions .btn.primary");
  await page.waitForTimeout(500);
  await home();
  const s1 = await page.evaluate(() => { const s = window.playnes.settings; return [s.heavy, s.rotorAir, s.autoGear, s.airTemp]; });
  check(JSON.stringify(s1) === '[true,true,true,"hot"]', `kept after a reload (${JSON.stringify(s1)})`);

  // A charter's approach and landing in a big jet, with weight in the controls: the co-pilot still brings it in.
  const start = async (id, m) => {
    await page.evaluate(([id, m]) => { window.playnes.progress.selectedPlane = id; window.playnes.startMission(m); }, [id, m]);
    await page.waitForSelector(".hud:not([hidden])", { timeout: 120000 });
    await page.waitForFunction(() => window.playnes.flight, null, { timeout: 60000 });
    await page.evaluate(() => (window.playnes.flight.timeScale = 6));
  };
  await start("g650er", { kind: "charter", from: "TRI", to: "CLT", passenger: { id: "family", icon: "x", spoken: "The Lopez family", count: 4 } });
  check(await page.evaluate(() => window.playnes.flight.d.heavy === true && window.playnes.flight.d.airTemp === "normal"), "charter: weight in the controls, a normal day");
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.playnes.flight.enterApproach());
  await page.waitForFunction(() => window.playnes.flight.phase === "approach", null, { timeout: 60000 });
  await page.waitForFunction(() => !window.playnes.flight || ["rollout", "done"].includes(window.playnes.flight.phase), null, { timeout: 240000 }).catch(() => {});
  const land = await page.evaluate(() => { const f = window.playnes.flight; return f ? { phase: f.phase, on: f.s.onGround, sink: f.result?.sinkFpm ?? f.result?.landing } : "done"; });
  check(land === "done" || land.on, `landed (${JSON.stringify(land)})`);
  await page.waitForSelector(".debrief", { timeout: 90000 }).catch(() => {});
  check(!!(await page.$(".debrief")), "the charter finishes");

  // The Chinook, straight down and fast: it settles into its downwash, says so, and the co-pilot catches it.
  await page.evaluate(() => window.playnes.screens.home());
  await start("ch47", { kind: "sandbox", airport: "TRI" });
  check(await page.evaluate(() => window.playnes.flight.d.rotorAir === true && window.playnes.flight.d.airTemp === "hot"), "Free Flight: rotor air, a hot day");
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const f = window.playnes.flight, h = f.d.hud, was = h.toast.bind(h);
    window.said = [];
    h.toast = (t, ...r) => { window.said.push(t); return was(t, ...r); };
    f.s.onGround = false;
    f.s.alt += 450;
    window.playnes.controls.setThrottle(0);
  });
  await page.waitForFunction(() => window.said.some((t) => /downwash/.test(t)), null, { timeout: 120000 }).catch(() => {});
  check(await page.evaluate(() => window.said.filter((t) => /downwash/.test(t)).length === 1), "the message comes once");
  await page.waitForTimeout(300);
  await shot("4-downwash");
  await page.waitForFunction(() => window.playnes.flight.s.onGround, null, { timeout: 120000 }).catch(() => {});
  check(await page.evaluate(() => window.playnes.flight.s.onGround && window.playnes.flight.phase !== "crashed"), "caught before the ground (crashes off)");
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
