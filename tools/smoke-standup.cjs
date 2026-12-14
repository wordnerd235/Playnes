// Dev tool: standing up in flight in the Chinook. Hovering 60 m up in Free Flight: "Stand up",
// the autopilot holds the hover while you walk the cabin, then back in the pilot's seat ("Fly").
// Usage: node tools/smoke-standup.cjs <base-url> <out-dir> [airport]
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
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const act = () => page.evaluate(() => window.playnes.flight.walkAction());

  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => {
    const p = window.playnes.progress;
    p.tourDone = true;
    p.heliTourDone = true;
    if (!p.planes.includes("ch47")) p.planes.push("ch47");
    p.selectedPlane = "ch47";
  });
  await page.click(".home-card.free", { force: true });
  await page.waitForSelector(".airport-grid", { timeout: 10000 });
  await page.click(`.airport-card:has-text('${code}')`, { force: true });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  // Up into a hover 60 m above the ground.
  await page.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.onGround = false; s.alt += 60; s.speed = 0; s.vs = 0; s.pitch = 0; s.bank = 0;
    f.d.controls.setThrottle(0.5, false);
  });
  await page.waitForTimeout(2000);
  check(await until(() => { const b = document.querySelector(".getout-btn"); return b && !b.hidden && b.textContent.includes("Stand up"); }, null, 20000), "Chinook: Stand up button in a hover");
  const alt0 = await page.evaluate(() => window.playnes.flight.s.alt);
  await page.click(".getout-btn", { force: true });
  check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }), "Chinook: stands up in flight");
  check(await page.evaluate(() => !!window.playnes.flight.autopilot), "Chinook: autopilot on");
  // Walk back down the cabin.
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.yaw = w.heading = 180; });
  await page.keyboard.down("w");
  await until(() => window.playnes.flight.walker.local[2] < 1, null, 60000);
  await page.keyboard.up("w");
  const w = await page.evaluate(() => window.playnes.flight.walker.local);
  check(w[2] < 2, `Chinook: walked toward the tail (z ${w[2].toFixed(2)})`);
  await page.waitForTimeout(6000);
  const air = await page.evaluate(() => { const s = window.playnes.flight.s; return { alt: s.alt, onGround: s.onGround, speed: s.speed }; });
  check(!air.onGround && Math.abs(air.alt - alt0) < 25 && air.speed < 15, `Chinook: hover held (height change ${(air.alt - alt0).toFixed(1)} m, speed ${air.speed.toFixed(1)} m/s)`);
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.view = "third"; w.yaw = 160; w.pitch = -10; });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(out, "standup-chinook.png") });
  // Back to the pilot's seat.
  await page.evaluate(() => {
    const w = window.playnes.flight.walker, seat = w.link.cabin.seats.find((x) => x.kind === "pilot");
    w.local = [seat.stand[0], w.local[1], seat.stand[1]];
    w.yaw = w.heading = 0;
  });
  await page.waitForTimeout(400);
  const label = await page.evaluate(() => window.playnes.flight.walker.actionLabel());
  check(label === "Fly", `Chinook: "Fly" by the pilot's seat (${label})`);
  await act();
  check(await until(() => !window.playnes.flight.walker, null, 30000), "Chinook: back in the pilot's seat");
  check(await page.evaluate(() => window.playnes.flight.autopilot === null), "Chinook: autopilot hands back the controls");

  console.log("errors", JSON.stringify(errors.slice(0, 5)));
  if (errors.length) failed = true;
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
