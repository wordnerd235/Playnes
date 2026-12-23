// Browser check: the "clean view" button. Not there without a game controller; with one, a tap hides the touch
// controls and another brings them back, flying and walking; the controller switched off brings
// them back too; and the choice is remembered.
// Usage: node tools/smoke-clean.cjs <base-url> <out-dir>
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
    window.__pad = null;
    navigator.getGamepads = () => [window.__pad];
    window.__plug = (on) => (window.__pad = on ? { connected: true, mapping: "standard", id: "test", index: 0, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) } : null);
  });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  const shown = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility === "visible"; }), sel);
  const TOUCH = [".yoke", ".yoke-knob", ".lever", ".lever-handle", "#hud-gear", "#hud-radio", ".flap-handle", ".look-pad", ".getout-btn", "#hud-help"];
  const there = () => page.evaluate((all) => all.filter((s) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility === "visible"; })), TOUCH);
  const count = async () => (await there()).length;
  // (The hidden browser draws a frame or two a second: give each change up to six seconds.)
  const soon = async (fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return true; await page.waitForTimeout(150); } return false; };
  const fly = async () => {
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid");
    await page.evaluate(() => {
      const p = window.playnes.progress;
      p.tourDone = p.heliTourDone = p.unlockAll = true;
      p.selectedPlane = "phenom300";
      localStorage.setItem("playnes.freeSave.v1", "");
      window.playnes.freeSave = null;
      window.playnes.startMission({ kind: "sandbox", airport: "TRI" });
    });
    await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free");
    await page.waitForTimeout(1500);
  };
  await page.goto(base);
  await fly();
  // (The last ones, Get out for one, come a moment after the start.)
  await soon(async () => (await count()) === TOUCH.length);
  const before = await there(), all = before.length;
  check(!(await shown("#hud-clean")), "no button without a controller");
  await page.evaluate(() => window.__plug(true));
  check(await soon(() => shown("#hud-clean")), "the button is there with a controller");
  const now = await there();
  check(now.length === all && all >= 8, `touch controls all still there (${all}${now.length === all ? "" : `, now without ${before.filter((x) => !now.includes(x)).join(" ")}`})`);
  await page.screenshot({ path: path.join(out, "1-controls.png") });
  await page.dispatchEvent("#hud-clean", "pointerdown");
  check(await soon(async () => (await count()) === 0), `a tap hides them (${await count()} left)`);
  check((await shown(".gauge-alt")) && (await shown("#hud-pause")) && (await shown(".minimap")) && (await shown(".clean-state")), "gauges, map, Pause and the power line stay");
  // The small pictures follow the playne.
  const mini = () => page.evaluate(() => ({ power: document.querySelector(".mini-power b").textContent, flaps: document.querySelector(".mini-flaps b").textContent, gear: document.querySelector(".mini-gear b").textContent }));
  await page.evaluate(() => { const f = window.playnes.flight; window.playnes.controls.setThrottle(0.7); f.s.flaps = 2; });
  check(await soon(async () => { const m = await mini(); return m.power === "70%" && m.flaps === "2" && m.gear === "DOWN"; }), `the small pictures show power, flaps and wheels (${Object.values(await mini()).join(", ")})`);
  await page.evaluate(() => { window.playnes.controls.setThrottle(0); });
  const hit = await page.evaluate(() => { const r = document.querySelector(".yoke").getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && !!e.closest(".yoke, .right-controls, .look"); });
  check(!hit, "nothing invisible to touch where the yoke was");
  await page.screenshot({ path: path.join(out, "2-clean.png") });
  await page.evaluate(() => window.__plug(false));
  check(await soon(async () => (await count()) === all), "controller off: the touch controls are back");
  await page.evaluate(() => window.__plug(true));
  check(await soon(async () => (await count()) === 0), "controller back on: clean again");
  // Walking.
  await page.evaluate(() => window.playnes.flight.getOut());
  await page.waitForFunction(() => window.playnes.flight.walker && document.querySelector(".walk-pad:not([hidden])"));
  await page.waitForTimeout(1500);
  check(await soon(async () => !(await shown(".walk-stick")) && !(await shown(".walk-btn.jump")) && (await shown(".walk-pad .clean-btn"))), "walking: stick and jump hidden, the button there");
  await page.screenshot({ path: path.join(out, "3-walk-clean.png") });
  await page.dispatchEvent(".walk-pad .clean-btn", "pointerdown");
  check(await soon(async () => (await shown(".walk-stick")) && (await shown(".walk-btn.jump"))), "walking: a tap brings them back");
  await page.screenshot({ path: path.join(out, "4-walk-controls.png") });
  await page.dispatchEvent(".walk-pad .clean-btn", "pointerdown");
  // Remembered.
  await page.reload();
  await fly();
  await page.evaluate(() => window.__plug(true));
  await soon(() => shown("#hud-clean"));
  check(await soon(async () => (await count()) === 0), "remembered the next time");
  await page.dispatchEvent("#hud-clean", "pointerdown");
  check(await soon(async () => (await count()) === all), "a tap brings them all back");
  console.log(errors.length ? `FAIL page errors: ${errors.slice(0, 3).join(" | ")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => {
  console.log("FAIL", e.message.slice(0, 400));
  process.exit(1);
});
