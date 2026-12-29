// Dev tool: the hangar on an iPhone: the 3D playne fills most of the screen, every button in view.
// (Owner, 29 Dec 2026: the 3D views there were "extremely small and unusable": the picture had no height at all.)
// Usage: node tools/smoke-phonehangar.cjs <base-url> <out-dir>
const { chromium, devices } = require("playwright");
const path = require("path");
(async () => {
  const [base, out] = process.argv.slice(2), b = await chromium.launch();
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const p = await (await b.newContext({ ...devices["iPhone 13 landscape"], deviceScaleFactor: 1, reducedMotion: "reduce" })).newPage();
  await p.goto(base + "?tier=low");
  // (Tapped again until it takes: with a live map behind the menu the first tap can come too early here.)
  for (let i = 0; i < 12 && !(await p.locator(".home-grid").isVisible()); i++) {
    await p.evaluate(() => document.querySelector(".big-go")?.click());
    await p.waitForTimeout(5000);
  }
  await p.waitForSelector(".home-grid", { timeout: 20000 });
  await p.evaluate(() => window.playnes.showHangar?.() ?? window.playnes.screens.hangar?.());
  if (!(await p.locator(".hangar-grid").count())) await p.locator(".home-grid >> text=Hangar").first().tap();
  await p.waitForSelector(".plane-card", { timeout: 30000 });
  for (const name of process.env.NEXT ? ["Osprey", "Blackbird", "G700"] : ["G700"]) {
    const card = p.locator(".plane-card", { hasText: name }).first();
    await card.scrollIntoViewIfNeeded();
    await card.tap();
    const spun = await p.waitForSelector(".plane-swatch.big.spinning canvas", { timeout: 40000 }).then(() => true, () => false);
    await p.waitForTimeout(800);
    const m = await p.evaluate(() => { const r = document.querySelector(".plane-swatch.big").getBoundingClientRect(), k = [...document.querySelectorAll(".plane-sheet-actions .btn")].map((e) => e.getBoundingClientRect()); return { w: r.width / innerWidth, h: r.height / innerHeight, btn: k.length > 0 && k.every((q) => q.top >= 0 && q.bottom <= innerHeight && q.right <= innerWidth), note: document.querySelector(".plane-note")?.textContent ?? "" }; });
    check(spun && m.w > 0.5 && m.h > 0.8, `${name}: the 3D picture fills ${Math.round(m.w * 100)}% x ${Math.round(m.h * 100)}% of the screen`);
    check(m.btn, `${name}: its buttons are in view`);
    if (name === "Blackbird") check(!/one seat/.test(m.note), "the Blackbird's note doesn't say one seat");
    await p.screenshot({ path: path.join(out, `phonehangar-${name}.png`) });
    await p.locator(".plane-sheet-actions .btn", { hasText: "Close" }).tap();
    await p.waitForTimeout(400);
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
