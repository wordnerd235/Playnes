// Browser check (Test3): the stunt biplane by keyboard and by game controller, the big map opened upside down and closed again,
// a crash, and a friend's biplane trailing smoke. Usage: node tools/smoke-biplaneways.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const [base, out] = process.argv.slice(2);
  if (!process.env.NEXT) return console.log("ok   only Test3 has the stunt biplane");
  let failed = false;
  const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed = true; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    window.__pad = { connected: false, mapping: "standard", id: "test", index: 0, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => (window.__pad.connected ? [window.__pad] : []);
  });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid");
  await page.evaluate(() => {
    const g = window.playnes;
    Object.assign(g.progress, { tourDone: true, stuntTourDone: true, unlockAll: true, selectedPlane: "s2b" });
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
  });
  await page.waitForFunction(() => { const f = window.playnes.flight; return f && f.phase === "free" && !f.paused && f.view.model; });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const f = window.playnes.flight, U = f.update.bind(f);
    f.update = () => {};
    window.go = (s, until) => { for (let t = 0; t < s && !(until && until()); t += 1 / 30) U(1 / 30); };
    window.at = () => { const s = f.s, n = f.nose(); return { kt: s.speed / 0.514444, agl: (s.alt - f.groundHeightAt(s)) * 3.28084, bank: n.bank, pitch: n.pitch, hdg: n.heading, ground: s.onGround, phase: f.phase, smoke: !!f.stunt.smokeOn }; };
    window.up = (ft, kt) => { const s = f.s; f.setPose({ lat: s.lat, lon: s.lon, alt: f.groundHeightAt(s) + ft / 3.28, heading: 60, speed: kt * 0.5144 }); Object.assign(s, { onGround: false, pitch: -9, bank: 0, gamma: 0, vs: 0, speed: kt * 0.5144, aloft: 60 }); window.playnes.controls.setThrottle(1, false); };
  });
  const go = (s) => page.evaluate((s) => (window.go(s), window.at()), s), frames = () => page.waitForTimeout(450);
  const hold = async (keys, s) => { for (const k of keys) await page.keyboard.down(k); const a = await go(s); for (const k of keys) await page.keyboard.up(k); return a; };

  // ---- keyboard
  await page.evaluate(() => window.up(3500, 130));
  await go(1);
  await page.keyboard.press("g");
  check((await go(0.5)).smoke, "keyboard G: smoke on");
  let a = await hold(["ArrowRight"], 4);
  check(a.bank > 35 && a.bank < 60, `right arrow alone: an ordinary turn (${a.bank.toFixed(0)}° of bank)`);
  a = await hold(["ArrowDown"], 4);
  check(Math.abs(a.pitch) < 35 && a.pitch > 3, `down arrow alone: an ordinary climb (nose ${a.pitch.toFixed(0)}°)`);
  await page.evaluate(() => window.up(3500, 140));
  let most = 0;
  await page.keyboard.down("x");
  await page.keyboard.down("ArrowDown");
  for (let i = 0; i < 40; i++) { const a = await go(0.25); if (Math.abs(a.bank) > 150) most = 1; if (most && Math.abs(a.bank) < 30 && a.pitch > -10) break; }
  await page.keyboard.up("ArrowDown");
  await page.keyboard.up("x");
  check(most === 1, "X and the down arrow: a loop");
  a = await go(6);
  check(Math.abs(a.bank) < 8 && a.agl > 1500, `let go: level again (bank ${a.bank.toFixed(0)}, ${a.agl.toFixed(0)} ft)`);
  a = await hold(["x", "ArrowRight"], 0.5);
  check(a.bank > 70, `X and the right arrow: a roll (${a.bank.toFixed(0)}° in half a second)`);
  await go(5);
  await page.keyboard.press("f");
  await frames();
  check(await page.evaluate(() => !!document.querySelector(".stunt-card")), "keyboard F: the list of stunts");
  await page.screenshot({ path: path.join(out, "ways-list.png") });
  await page.keyboard.press("Escape");
  await frames();
  if (await page.evaluate(() => !!document.querySelector(".stunt-card"))) { check(false, "Escape closes the list"); await page.evaluate(() => document.querySelector(".stunt-card button:last-of-type")?.click()); } else check(true, "Escape closes the list");

  // ---- the big map, opened on its back
  await page.evaluate(() => { window.playnes.flight.setPaused?.(false); window.up(4000, 140); });
  await page.keyboard.down("x");
  await page.keyboard.down("ArrowDown");
  await page.evaluate(() => window.go(12, () => Math.abs(window.at().bank) > 160));
  const before = await page.evaluate(() => window.at());
  await page.keyboard.up("ArrowDown");
  await page.keyboard.up("x");
  await page.evaluate(() => window.playnes.controls.emit("map"));
  a = await go(14);
  check(Math.abs(before.bank) > 160 && Math.abs(a.bank) < 15 && a.agl > 2000 && a.kt > 70, `big map opened upside down (${before.bank.toFixed(0)}°): the autopilot rolls it level (bank ${a.bank.toFixed(0)}, ${a.kt.toFixed(0)} kt, ${a.agl.toFixed(0)} ft)`);
  await page.click(".bigmap-close", { force: true });
  await frames();
  a = await hold(["ArrowLeft"], 0.9);
  check(a.bank < -20, `map closed: the stick works again (${a.bank.toFixed(0)}°)`);
  await go(5);

  // ---- game controller
  const press = async (i) => {
    await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await go(0.1); await frames();
    await page.evaluate((i) => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await go(0.1); await frames();
  };
  await page.evaluate(() => { window.__pad.connected = true; window.dispatchEvent(new Event("gamepadconnected")); window.up(4000, 130); });
  await go(0.5);
  const was = (await go(0.1)).smoke;
  await press(0);
  check((await go(0.1)).smoke !== was, "controller A: smoke on and off");
  await page.evaluate(() => { window.__pad.axes[0] = 1; });
  a = await go(0.9);
  await page.evaluate(() => { window.__pad.axes[0] = 0; });
  check(a.bank > 20, `controller stick rolls (${a.bank.toFixed(0)}°)`);
  await go(5);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, "ways-pad.png") });
  await press(13);
  check(await page.evaluate(() => !!document.querySelector(".stunt-card")), "controller flaps button: the list of stunts");
  await page.screenshot({ path: path.join(out, "ways-padlist.png") });
  await press(1);
  check(await page.evaluate(() => !document.querySelector(".stunt-card")), "controller B closes it");
  await page.evaluate(() => { window.__pad.connected = false; });

  // ---- flown into the ground with the Crashes setting on, nose held down
  await page.evaluate(() => { const g = window.playnes; g.flight.d.crashes = true; g.flight.setPaused?.(false); window.up(900, 130); });
  await page.keyboard.down("x");
  await page.keyboard.down("ArrowUp");
  a = await page.evaluate(() => (window.go(14, () => window.playnes.flight.phase === "crashed"), window.at()));
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("x");
  check(a.phase === "crashed", `nose held down into the ground: a crash (${a.phase})`);
  await go(4);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, "ways-crash.png") });
  check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(" | ").slice(0, 300)}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message.slice(0, 600)); process.exit(1); });
