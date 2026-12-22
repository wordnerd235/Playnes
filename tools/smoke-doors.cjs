// Dev tool: avatars step 3. A business jet's airstair (Latitude), the Chinook's rear ramp and the
// F-16's canopy and ladder: get out, go outside, come back in, take the controls.
// Usage: node --experimental-strip-types tools/smoke-doors.cjs <base-url> <out-dir> [airport]
// (ONLY=latitude|ch47|f16 runs just that one.)
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const { RIGS } = await import(path.join(__dirname, process.env.NEXT ? "../src/next/rigs.ts" : "../src/data/rigs.ts")); // (NEXT=1: Test3)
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
  const shot = (n) => page.screenshot({ path: path.join(out, `doors-${n}.png`) });
  const W = () => page.evaluate(() => {
    const f = window.playnes.flight, w = f.walker;
    return w ? { where: w.where, local: w.local, h: w.h, label: w.actionLabel(), door: f.view.door } : { where: null, door: f.view.door };
  });
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const act = () => page.evaluate(() => window.playnes.flight.walkAction());
  // Stand at a spot in the cabin (playne frame), on whatever floor is there.
  const walkerAt = (x, z, yaw) => page.evaluate(([x, z, yaw]) => {
    const w = window.playnes.flight.walker, f = w.floorAt(x, z);
    w.local = [x, f ? f.y : 0, z];
    w.yaw = w.heading = yaw;
    w.lvel = { x: 0, z: 0 };
  }, [x, z, yaw]);
  const walkUntil = async (where, ms = 90000) => {
    await page.keyboard.down("w");
    const ok = await until((where) => window.playnes.flight.walker && window.playnes.flight.walker.where === where, where, ms);
    await page.keyboard.up("w");
    return ok;
  };
  const lookBack = async (deg) => {
    await page.evaluate((deg) => { const f = window.playnes.flight, w = f.walker; w.yaw = (f.s.heading + deg + 360) % 360; w.view = "third"; }, deg);
    await page.waitForTimeout(1500);
  };
  const faceWorld = (deg) => page.evaluate((deg) => { const f = window.playnes.flight, w = f.walker; w.yaw = w.heading = (f.s.heading + deg + 360) % 360; w.view = "first"; }, deg);

  const start = async (plane) => {
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((plane) => {
      const p = window.playnes.progress;
      p.tourDone = true;
      p.heliTourDone = true;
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
  const getOut = async () => {
    await page.waitForSelector(".getout-btn:not([hidden])", { timeout: 30000 }).catch(() => {});
    await page.click(".getout-btn", { force: true });
  };
  const takeControls = async (name, rig) => {
    const pilot = rig.cabin.seats.find((s) => s.kind === "pilot");
    await walkerAt(pilot.stand[0], pilot.stand[1], 0);
    await page.waitForTimeout(400);
    const w = await W();
    check(w.label === "Fly", `${name}: "Fly" by the pilot's seat (${w.label})`);
    await act();
    check(await until(() => !window.playnes.flight.walker, null, 30000), `${name}: sits down and takes the controls`);
    check(await until(() => window.playnes.flight.view.door < 0.01, null, 90000), `${name}: door shut`);
  };

  const only = process.env.ONLY;
  // ---------------- Latitude: the airstair
  if (!only || only === "latitude") {
    const rig = RIGS.latitude, cabin = rig.cabin;
    await start("latitude");
    await getOut();
    check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }), "Latitude: stands up into the cabin");
    await walkerAt(cabin.door.inside[0], cabin.door.inside[1], 270);
    await page.waitForTimeout(400);
    let w = await W();
    check(w.label === "Open door", `Latitude: at the door inside: "${w.label}"`);
    await act();
    check(await until(() => window.playnes.flight.view.door > 0.99, null, 20000), "Latitude: door opens and the steps fold out");
    check(await walkUntil("ground"), "Latitude: walks down the steps onto the ground");
    w = await W();
    const gAlt = await page.evaluate(() => window.playnes.flight.s.alt);
    check(Math.abs(w.h - gAlt) < 0.6, `Latitude: feet on the ground (${(w.h - gAlt).toFixed(2)} m from the wheels)`);
    await page.evaluate(() => { window.playnes.flight.walker.local = [0, 0, 0]; });
    await faceWorld(-90); // a few steps away from the door, then look back
    await page.keyboard.down("w"); await page.waitForTimeout(2500); await page.keyboard.up("w");
    await lookBack(110);
    await shot("1-latitude-airstair");
    await faceWorld(90);
    check(await walkUntil("cabin"), "Latitude: walks back up the steps into the cabin");
    await takeControls("Latitude", rig);
  }

  // ---------------- Chinook: the rear ramp
  if (!only || only === "ch47") {
    const rig = RIGS.ch47, cabin = rig.cabin;
    await start("ch47");
    await getOut();
    check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }), "Chinook: stands up in the cockpit");
    await walkerAt(cabin.door.inside[0], cabin.door.inside[1], 180);
    await page.waitForTimeout(400);
    let w = await W();
    check(w.label === "Open door", `Chinook: at the ramp inside: "${w.label}"`);
    await act();
    check(await until(() => window.playnes.flight.view.door > 0.99, null, 60000), "Chinook: the ramp lowers");
    check(await walkUntil("ground"), "Chinook: walks down the ramp onto the ground");
    await page.keyboard.down("w"); await page.waitForTimeout(3000); await page.keyboard.up("w");
    await lookBack(10);
    await shot("2-chinook-ramp");
    await faceWorld(0);
    check(await walkUntil("cabin"), "Chinook: walks back up the ramp");
    const troop = cabin.seats.find((s) => s.kind !== "pilot" && s.kind !== "copilot" && s.facing === 90);
    await walkerAt(troop.stand[0], troop.stand[1], 0);
    await page.waitForTimeout(400);
    w = await W();
    check(w.label === "Sit", `Chinook: "Sit" by a troop seat (${w.label})`);
    await act();
    check(await until(() => window.playnes.flight.walker.where === "seat", null, 20000), "Chinook: sits sideways on a troop seat");
    await page.evaluate(() => { window.playnes.flight.walker.view = "first"; });
    await page.waitForTimeout(1200);
    await shot("3-chinook-troop-seat");
    await act();
    check(await until(() => window.playnes.flight.walker.where === "cabin", null, 20000), "Chinook: stands up again");
    await takeControls("Chinook", rig);
  }

  // ---------------- F-16: canopy and ladder
  if (!only || only === "f16") {
    await start("f16");
    await getOut();
    check(await until(() => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, 60000), "F-16: canopy opens and you climb down the ladder");
    let w = await W();
    check(w.door > 0.9, "F-16: canopy left open");
    check(w.label === "Climb in" || w.label === "Close door", `F-16: "${w.label}" by the ladder`);
    await page.keyboard.down("s"); await page.waitForTimeout(1500); await page.keyboard.up("s");
    await lookBack(60);
    await shot("4-f16-ladder");
    const rig = RIGS.f16;
    await page.evaluate(([x, z]) => {
      const f = window.playnes.flight, w = f.walker, s = f.s, c = Math.cos((s.heading * Math.PI) / 180), sn = Math.sin((s.heading * Math.PI) / 180);
      // Playne frame (x left, z nose) to east/north.
      const e = z * sn - x * c, n = z * c + x * sn, M = 111320;
      w.lat = s.lat + n / M; w.lon = s.lon + e / (M * Math.cos((s.lat * Math.PI) / 180));
    }, rig.cabin.door.outside);
    await page.waitForTimeout(400);
    w = await W();
    check(w.label === "Climb in", `F-16: "Climb in" at the ladder (${w.label})`);
    await act();
    await page.waitForTimeout(900);
    await shot("5-f16-climbing");
    check(await until(() => !window.playnes.flight.walker, null, 30000), "F-16: climbs in and takes the controls");
    check(await until(() => window.playnes.flight.view.door < 0.01, null, 15000), "F-16: canopy shuts");
  }

  console.log("errors", JSON.stringify(errors.slice(0, 5)));
  if (errors.length) failed = true;
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
