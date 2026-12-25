// Browser check (Test3): in first person you look over your shoulder, not round to your own face (owner, 25 Dec 2026).
// Usage: node tools/smoke-neck.cjs <base-url> <out-dir> [playne ids]
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  if (!process.env.NEXT) return console.log("ok   (only Test3 has it)");
  const [base, out, ids = "phenom100,c172"] = process.argv.slice(2);
  const browser = await chromium.launch();
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  for (const id of ids.split(",")) {
    const page = await (await browser.newContext({ viewport: { width: 900, height: 600 }, reducedMotion: "reduce" })).newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((id) => { const p = window.playnes.progress; p.tourDone = true; if (!p.planes.includes(id)) p.planes.push(id); p.selectedPlane = id; }, id);
    await page.click(".home-card.free", { force: true });
    await page.waitForSelector(".airport-grid", { timeout: 10000 });
    await page.click(".airport-card:has-text('TRI')", { force: true });
    await page.waitForFunction(() => window.playnes.flight?.phase === "free", null, { timeout: 90000 });
    await page.waitForTimeout(1500);
    const yaw = await page.evaluate(() => { const v = window.playnes.flight.planeView ?? window.playnes.flight.view; v.setMode?.("cockpit"); v.mode = "cockpit"; for (let i = 0; i < 40; i++) v.addLook(12, 0); return v.lookYaw; });
    check(Math.abs(yaw) <= 120.01, `${id}: the look stops at the shoulder (${yaw.toFixed(0)} degrees)`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `neck-${id}.png`) });
    check(!errors.length, `${id}: no page errors ${errors.slice(0, 2).join(" | ")}`);
    await page.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
