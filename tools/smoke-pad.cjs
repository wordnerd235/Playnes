// Browser check: a game controller (a pretend one) gets you out of the seat. High up, X stands you up,
// the left stick walks you down the cabin and X sits you down again; on the ground X gets you out. Speed
// brakes with the power up say why they stay in, instead of "speed brakes out". The controller view
// shows each flap step's speed and the speed brakes. The "you have landed" card closes (B) and the
// playne stays where it is.
// Usage: node tools/smoke-pad.cjs <base-url> <out-dir>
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
  const soon = async (fn, n = 60) => { for (let i = 0; i < n; i++) { if (await fn()) return true; await page.waitForTimeout(150); } return false; };
  // (Held until the game has read the controller again, however slowly frames come.)
  const press = async (i) => {
    const hold = (on) => page.evaluate(([i, on]) => new Promise((ok) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; let n = 0; const f = () => (++n > 3 ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), [i, on]);
    await hold(true);
    await hold(false);
  };
  const stick = (x, y) => page.evaluate(([x, y]) => { window.__pad.axes[0] = x; window.__pad.axes[1] = y; }, [x, y]);
  const look = (f, a) => page.evaluate(f, a);
  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid");
  await look(() => {
    const g = window.playnes, p = g.progress;
    p.tourDone = p.heliTourDone = p.unlockAll = true;
    p.selectedPlane = "phenom300";
    g.freeSave = null;
    const say = g.audio.say.bind(g.audio);
    window.__said = [];
    g.audio.say = (l, o) => { window.__said.push(l.text); return say(l, o); };
    g.startMission({ kind: "sandbox", airport: "TRI" });
  });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free" && window.playnes.flight.freeReady !== false);
  await page.waitForTimeout(1500);

  // Settings, B with something changed: asks to save, with Yes picked; B again keeps editing; A saves.
  const ring = () => look(() => document.querySelector(".pad-focus")?.textContent.trim().slice(0, 30) ?? "");
  const settings = () => look(() => { const g = window.playnes; g.flight.setPaused(true); g.screens.parentCorner(() => { window.__left = (window.__left ?? 0) + 1; g.screens.root.hidden = true; }); });
  await settings();
  await press(1);
  check(await soon(() => look(() => window.__left === 1)), "settings, nothing changed: B just goes back");
  await settings();
  await look(() => (document.querySelector("#set-minutes").value = "20"));
  await press(1);
  check(await soon(async () => (await ring()) === "Yes"), `settings changed: B asks, with "${await ring()}" picked`);
  await page.screenshot({ path: path.join(out, "0-save-question.png") });
  await press(1);
  check(await look(() => !document.querySelector(".ask-save") && window.__left === 1 && document.querySelector("#set-minutes").value === "20"), "B on the question: back to the settings, nothing lost");
  await press(1);
  await soon(async () => (await ring()) === "Yes");
  await press(0);
  check(await soon(() => look(() => window.__left === 2 && window.playnes.settings.sessionMinutes === 20)), "A on Yes: saved, and back");
  await settings();
  await look(() => (document.querySelector("#set-minutes").value = "45"));
  await page.click('.parent [aria-label="Close"]');
  await page.click(".ask-save .btn.secondary");
  check(await look(() => window.__left === 3 && window.playnes.settings.sessionMinutes === 20), "No: back without saving");
  await look(() => { window.playnes.settings.sessionMinutes = 0; window.playnes.flight.setPaused(false); });

  // Free Flight's page with a saved flight: "Keep flying" is the button picked.
  await look(() => { const g = window.playnes; g.flight.setPaused(true); g.freeSave = g.flight.snapshot(); g.screens.freeFlight(); });
  check(await soon(async () => (await ring()).startsWith("Keep flying")), `Free Flight with a saved flight: "${await ring()}" is picked`);
  await page.screenshot({ path: path.join(out, "0-keep-flying.png") });
  await look(() => { const g = window.playnes; g.freeSave = null; g.screens.root.hidden = true; g.flight.setPaused(false); });

  // The card after landing: B closes it, and the playne hasn't moved.
  await look(() => { window.__at = { ...window.playnes.flight.s }; window.playnes.flight.onArrived(window.playnes.flight.dep.airport); window.playnes.flight.setPaused(true); });
  await page.waitForSelector(".arrival-close");
  await page.screenshot({ path: path.join(out, "1-landed.png") });
  await press(1);
  check(await soon(() => look(() => !document.querySelector(".arrival-close") && !window.playnes.flight.paused)), "landed card: B closes it and the game goes on");
  check(await look(() => { const a = window.__at, s = window.playnes.flight.s; return Math.hypot(a.lat - s.lat, a.lon - s.lon) * 111320 < 3; }), "...right where the playne is");

  // In the air.
  await look(() => {
    const g = window.playnes, f = g.flight;
    Object.assign(f.s, { onGround: false, alt: f.s.alt + 1500, speed: 100, gearDown: false, flaps: 0, pitch: 2, bank: 0, vs: 0 });
    g.controls.setThrottle(0.9);
    window.__said.length = 0;
  });
  await page.waitForTimeout(1200);
  await press(3);
  await page.waitForTimeout(600);
  check(await look(() => !window.__said.some((t) => /speed brakes out/i.test(t)) && /less power/i.test(document.body.innerText)), "speed brakes at 90% power: says they need less power, not that they're out");
  await look(() => window.playnes.controls.setThrottle(0.3));
  await page.waitForTimeout(700);
  await press(3);
  check(await soon(() => look(() => window.__said.some((t) => /speed brakes out/i.test(t)) && window.playnes.flight.speedbrakeOut), 20), "speed brakes at 30% power: out, and it says so");
  await page.dispatchEvent("#hud-clean", "pointerdown");
  check(await soon(() => look(() => document.body.classList.contains("clean-view") && document.querySelector(".mini-brake b").textContent === "BRAKE OUT")), "controller view: speed brakes shown out");
  const steps = await look(() => [...document.querySelectorAll(".mini-step")].map((e) => e.innerText.replace(/\s+/g, " ")));
  check(steps.length === 3 && steps.every((t) => /\d+ kt/.test(t)), `controller view: speeds for the flaps (${steps.join(", ")})`);
  check(await look(() => /stand up/i.test(document.querySelector(".mini-use:not([hidden])")?.textContent ?? "")), "controller view: X says Stand up");
  await page.screenshot({ path: path.join(out, "2-controller-view.png") });
  await press(3);

  await press(2);
  check(await soon(() => look(() => !!window.playnes.flight.walker), 120), "X stands you up in flight");
  await soon(() => look(() => window.playnes.controls.ctx.walking && window.playnes.flight.walker?.where === "cabin"), 80);
  await page.waitForTimeout(2500);
  const where = () => look(() => [...window.playnes.flight.walker.local]);
  const from = await where();
  let gone = 0;
  for (const [x, y] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
    await stick(x, y);
    await page.waitForTimeout(3000); // (side-on in a narrow aisle is slow: about half a metre a second)
    const at = await where();
    gone = Math.max(gone, Math.hypot(at[0] - from[0], at[2] - from[2]));
  }
  await stick(0, 0);
  check(gone > 0.4, `the left stick walks you about the cabin (${gone.toFixed(1)} m)`);
  await page.screenshot({ path: path.join(out, "3-walking.png") });
  check(await look(() => !window.playnes.flight.s.onGround), "still flying");

  // The bumpers zoom: standing in the cabin, and on the big map (owner, 26 Dec 2026).
  const hold = (i, on) => look(([i, on]) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [i, on]);
  const fov = () => look(() => (window.playnes.world.engine.camera.fov * 180) / Math.PI);
  const wide = await fov();
  await hold(5, true);
  check(await soon(async () => (await fov()) < wide / 2), `right bumper on foot: closer (${wide.toFixed(0)} to ${(await fov()).toFixed(0)} degrees)`);
  await page.screenshot({ path: path.join(out, "4-closer.png") });
  await hold(5, false);
  await hold(4, true);
  check(await soon(async () => Math.abs((await fov()) - wide) < 1), "left bumper: back out again");
  await hold(4, false);
  check(await look(() => Math.abs(window.playnes.controls.state.throttle - 0.3) < 0.02), "...and the power stayed where it was");
  await look(() => window.playnes.flight.openMap()); // (RT opens it from the seat; here you're on foot)
  await page.waitForSelector(".bigmap", { state: "visible" });
  await page.waitForTimeout(400);
  const scale = () => look(() => window.playnes.flight.d.hud.bigmap.view.scale);
  const s0 = await scale();
  await hold(5, true);
  check(await soon(async () => (await scale()) > s0 * 1.4), "right bumper on the map: zooms in");
  await hold(5, false);
  const s1 = await scale();
  await hold(4, true);
  check(await soon(async () => (await scale()) < s1 / 1.4), "left bumper on the map: zooms out");
  await hold(4, false);
  console.log(errors.length ? `FAIL page errors: ${errors.slice(0, 3).join(" | ")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => {
  console.log("FAIL", e.message.slice(0, 400));
  process.exit(1);
});
