// Dev tool: avatars step 2. Phenom 300E: get out of the pilot's seat, walk to the door, open it,
// walk down the steps onto the ground and back up, take the controls; then in flight: stand up
// (the autopilot flies), walk the aisle, sit in a passenger seat, stand, sit back in the pilot's
// seat. Cessna 172: open the door, climb out, climb back in.
// Usage: node tools/smoke-cabin.cjs <base-url> <out-dir> [airport]
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out, code = "TRI"] = process.argv.slice(2);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 620 }, reducedMotion: "reduce", hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
    if (!ok) failed = true;
  };
  const shot = (n) => page.screenshot({ path: path.join(out, `cabin-${n}.png`) });
  const W = () => page.evaluate(() => {
    const f = window.playnes.flight, w = f.walker;
    return w ? { where: w.where, local: w.local, lat: w.lat, lon: w.lon, h: w.h, label: w.actionLabel(), seat: w.seat && w.seat.kind, door: f.view.door } : { where: null, door: f.view.door };
  });
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const act = () => page.evaluate(() => window.playnes.flight.walkAction());
  const walkerAt = (p, yaw) => page.evaluate(([p, yaw]) => { const w = window.playnes.flight.walker; w.local = p; w.yaw = w.heading = yaw; }, [p, yaw]);

  const start = async (plane) => {
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((plane) => {
      const p = window.playnes.progress;
      p.tourDone = true;
      if (!p.planes.includes(plane)) p.planes.push(plane);
      p.selectedPlane = plane;
      localStorage.setItem("playnes.freeSave.v1", "");
    }, plane);
    await page.click(".home-card.free", { force: true });
    await page.waitForSelector(".airport-grid", { timeout: 10000 });
    await page.click(`.airport-card:has-text('${code}')`, { force: true });
    await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 90000 });
    await page.waitForTimeout(2500);
  };

  // ---------------- Phenom 300E on the ground
  await start("phenom300");
  await page.waitForSelector(".getout-btn:not([hidden])", { timeout: 30000 }).catch(() => {});
  check(await page.isVisible(".getout-btn"), "Get out button while parked");
  await page.click(".getout-btn", { force: true });
  check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }), "stands up into the cabin");
  let w = await W();
  check(w.label === null || w.label === "Fly", `by the cockpit (${JSON.stringify(w.local.map((v) => +v.toFixed(2)))}, ${w.label})`);
  await shot("1-stood-up");
  // Walk back toward the door (yaw 180 = toward the tail).
  await walkerAt([0.1, 0.71 + 0.34, 3.85], 270);
  await page.waitForTimeout(400);
  w = await W();
  check(w.label === "Open door", `at the door inside: "${w.label}"`);
  await act();
  check(await until(() => window.playnes.flight.view.door > 0.99, null, 20000), "door opens and the steps fold out");
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.view = "third"; });
  await shot("2-door-open-inside");
  // Out the door: forward = +x (the playne's left) is yaw -90.
  await walkerAt([0.45, 0.78 + 0.34, 3.835], 270);
  await page.keyboard.down("w");
  check(await until(() => window.playnes.flight.walker.where === "ground", null, 90000), "walks down the steps onto the ground");
  await page.keyboard.up("w");
  w = await W();
  const gAlt = await page.evaluate(() => window.playnes.flight.s.alt);
  check(Math.abs(w.h - gAlt) < 0.6, `feet on the ground (${(w.h - gAlt).toFixed(2)} m from the wheels)`);
  // Look back at the playne.
  await page.evaluate(() => { const f = window.playnes.flight, w = f.walker; w.yaw = (f.s.heading + 60) % 360; w.view = "third"; });
  await page.waitForTimeout(1200);
  await shot("3-outside-door");
  // And back up: face the playne (its right, from its left side).
  await page.evaluate(() => { const f = window.playnes.flight, w = f.walker; w.yaw = w.heading = (f.s.heading + 90) % 360; });
  await page.keyboard.down("w");
  check(await until(() => window.playnes.flight.walker.where === "cabin", null, 90000), "walks up the steps into the cabin");
  await page.keyboard.up("w");
  await shot("4-on-the-steps");
  // To the cockpit and take the controls.
  await walkerAt([0.12, 0.75 + 0.34, 4.45], 0);
  await page.waitForTimeout(300);
  w = await W();
  check(w.label === "Fly", `"Fly" by the pilot's seat (${w.label})`);
  await act();
  check(await until(() => !window.playnes.flight.walker, null, 30000), "sits down and takes the controls");
  check(await page.evaluate(() => window.playnes.flight.view.doorTarget === 0), "door closing");
  check(await until(() => window.playnes.flight.view.door < 0.01, null, 90000), "door shut");
  check(await page.isVisible(".hud-top"), "flight HUD back");

  // ---------------- Phenom 300E in flight
  await page.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.onGround = false; s.alt += 1800; s.speed = 120; s.vs = 0; s.pitch = 2; s.bank = 0; s.gearDown = false; s.throttle = 0.6;
    f.d.controls.setThrottle(0.6, false);
  });
  await page.waitForTimeout(3000);
  const alt0 = await page.evaluate(() => window.playnes.flight.s.alt);
  check(await until(() => { const b = document.querySelector(".getout-btn"); return b && !b.hidden && b.textContent.includes("Stand up"); }, null, 20000), "Stand up button in flight");
  await page.click(".getout-btn", { force: true });
  check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }), "stands up in flight");
  // Walk down the aisle toward the tail.
  await walkerAt([0, 0.71 + 0.34, 3.2], 180);
  await page.keyboard.down("w");
  await until(() => window.playnes.flight.walker.local[2] < 1.5, null, 60000);
  await page.keyboard.up("w");
  w = await W();
  check(w.local[2] < 2.5 && Math.abs(w.local[0]) < 0.2, `walked the aisle (${w.local.map((v) => v.toFixed(2)).join(", ")})`);
  const air = await page.evaluate(() => { const s = window.playnes.flight.s; return { alt: s.alt, onGround: s.onGround, speed: s.speed }; });
  check(!air.onGround && Math.abs(air.alt - alt0) < 120, `autopilot holds the playne (height change ${(air.alt - alt0).toFixed(0)} m, speed ${air.speed.toFixed(0)} m/s)`);
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.view = "first"; w.yaw = 180; w.pitch = -5; });
  await page.waitForTimeout(800);
  await shot("5-aisle-in-flight");
  // Sit in a passenger seat (stand spot of the seat at z 1.12, facing forward).
  await walkerAt([0.08, 0.71 + 0.34, 1.12], 0);
  await page.waitForTimeout(300);
  w = await W();
  check(w.label === "Sit", `"Sit" by a passenger seat (${w.label})`);
  await act();
  check(await until(() => window.playnes.flight.walker.where === "seat", null, 20000), "sits in a passenger seat");
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.view = "third"; w.yaw = 160; w.pitch = -10; });
  await page.waitForTimeout(1000);
  await shot("6-pax-seat");
  w = await W();
  check(w.label === "Stand up", `"Stand up" in the seat (${w.label})`);
  await act();
  check(await until(() => window.playnes.flight.walker.where === "cabin", null, 20000), "stands up again");
  await walkerAt([0.12, 0.75 + 0.34, 4.45], 0);
  await page.waitForTimeout(300);
  await act();
  check(await until(() => !window.playnes.flight.walker, null, 30000), "back in the pilot's seat");
  check(await page.evaluate(() => window.playnes.flight.autopilot === null), "autopilot hands back the controls");

  // ---------------- Cessna 172
  await start("c172");
  await page.click(".getout-btn", { force: true });
  check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, 60000), "Cessna: door opens and you climb out");
  w = await W();
  check(w.door > 0.9, "Cessna: door left open");
  check(w.label === "Climb in" || w.label === "Close door", `Cessna: "${w.label}" at the door`);
  await page.evaluate(() => { const f = window.playnes.flight, w = f.walker; w.yaw = (f.s.heading + 40) % 360; w.view = "third"; });
  await page.waitForTimeout(1200);
  await shot("7-cessna-out");
  await act();
  await page.waitForTimeout(500);
  await shot("8-cessna-climbing-in");
  check(await until(() => !window.playnes.flight.walker, null, 30000), "Cessna: climbs in and takes the controls");
  check(await until(() => window.playnes.flight.view.door < 0.01, null, 10000), "Cessna: door shuts");

  console.log("errors", JSON.stringify(errors.slice(0, 5)));
  if (errors.length) failed = true;
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
