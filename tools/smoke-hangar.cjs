// Browser check: flicking through the hangar with a game controller. However many playnes are looked at, one 3D
// viewer, one playne's worth of graphics memory and no opened pictures left behind (owner, 26 Dec 2026: "a short
// stutter or a total crash that relaunches the game to the title screen": every card started a 3D engine of its own
// and left some 45 MB of opened pictures).   Usage: node tools/smoke-hangar.cjs <base-url> <out-dir>
const { chromium } = require("playwright"), { mkdirSync } = require("fs"), path = require("path");
(async () => {
  const [base, out] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  let failed = false;
  const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed = true; };
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  await ctx.addInitScript(() => {
    window.__pad = { connected: true, mapping: "standard", id: "test", index: 0, timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.__pad];
    // Every 3D context asked for, and every picture opened and not closed again (bytes).
    const S = (window.__seen = { contexts: 0, live: 0, open: 0, most: 0, tex: 0, mostTex: 0, long: [] });
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      const c = get.call(this, kind, ...a);
      if (c && /webgl/.test(kind) && !this.__counted) { this.__counted = true; S.contexts++; S.live++; this.addEventListener("webglcontextlost", () => S.live--); }
      return c;
    };
    const open = window.createImageBitmap, size = new WeakMap(), close = ImageBitmap.prototype.close;
    window.createImageBitmap = async (...a) => { const b = await open(...a); if (b.width <= 256) return b; /* (the map's tiles) */ size.set(b, b.width * b.height * 4); S.open += size.get(b); S.most = Math.max(S.most, S.open); return b; };
    ImageBitmap.prototype.close = function () { S.open -= size.get(this) ?? 0; size.delete(this); return close.call(this); };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) S.long.push(Math.round(e.duration)); }).observe({ entryTypes: ["longtask"] }); } catch {}
  });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => /3D viewer|context/i.test(m.text()) && console.log("     ", m.text().slice(0, 160)));
  const press = async (i) => { for (const on of [true, false]) await page.evaluate(([i, on]) => new Promise((ok) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; let n = 0; const f = () => (++n > 3 ? ok() : requestAnimationFrame(f)); f(); }), [i, on]); };
  const seen = () => page.evaluate(() => ({ ...window.__seen, long: window.__seen.long.splice(0), canvases: document.querySelectorAll("canvas.plane-spin").length, title: document.querySelector(".plane-sheet-title")?.textContent }));
  const mb = (n) => Math.round(n / 1e6);
  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid");
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = g.progress.unlockAll = true; g.screens.hangar(); });
  await page.waitForSelector(".plane-card");
  await page.waitForTimeout(800);
  const start = await seen();
  await page.evaluate(() => document.querySelectorAll(".plane-card")[2].click());
  await page.waitForSelector("canvas.plane-spin.ready");
  const one = await seen();
  console.log(`      one card: contexts ${one.contexts - start.contexts}, opened pictures ${mb(one.open - start.open)} MB (most ${mb(one.most)}), long tasks ${one.long.filter((v) => v > 90)}`);
  // Quickly through a whole round of the hangar and then some, then back to the grid and in again, four times.
  for (let i = 0; i < 10; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(i % 3 ? 90 : 700); }
  for (let i = 0; i < 4; i++) { await press(1); await page.waitForTimeout(120); await press(15); await press(0); await page.waitForTimeout(i % 2 ? 150 : 700); }
  await page.waitForSelector("canvas.plane-spin.ready");
  for (let i = 0; i < 40; i++) { const s = await seen(); if (s.open - start.open < 2e6 && s.canvases === 1) break; await page.waitForTimeout(300); }
  const end = await seen();
  console.log(`      after 14 more: contexts ${end.contexts - start.contexts} (live ${end.live - start.live}), opened pictures ${mb(end.open - start.open)} MB (most ${mb(end.most)}), long tasks ${end.long.filter((v) => v > 90)}, showing ${end.title}`);
  await page.screenshot({ path: path.join(out, "hangar-card.png") });
  check(end.contexts - start.contexts <= 1, "one 3D viewer for the whole hangar");
  check(mb(end.open - start.open) <= 2, "no opened pictures left behind");
  check(mb(end.most) <= 100, "never more than two playnes' pictures open at once");
  check(end.canvases === 1, "one playne on show");
  // Picking it: back on the grid, still fine, and the viewer goes when the hangar does.
  await page.evaluate(() => { const b = [...document.querySelectorAll(".plane-sheet-actions .btn")].pop(); b.click(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.playnes.screens.home());
  let gone;
  for (let i = 0; i < 30; i++) { gone = await seen(); if (gone.live - start.live === 0) break; await page.waitForTimeout(300); }
  check(gone.live - start.live === 0, "the viewer is given back on leaving the hangar");
  check(!errors.length, `no errors ${errors.slice(0, 2).join(" | ")}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 300)); process.exit(1); });
