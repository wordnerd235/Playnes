// Browser check: "Save to a file" holds the settings (also ones just changed on the page), never the map keys, and
// loading it on a fresh device brings them back, on the page and after a reload.
// Usage: node tools/smoke-save.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const errors = [];
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const open = async () => {
    const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce", acceptDownloads: true })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { page.asked = d.message(); void d.accept(); });
    await page.goto(base);
    return page;
  };
  const home = async (page) => {
    await page.click(".big-go");
    await page.waitForSelector(".home-grid", { timeout: 60000 });
  };
  const settings = (page) => page.evaluate(() => window.playnes.screens.parentCorner(() => window.playnes.screens.home()));

  const a = await open();
  await home(a);
  await a.evaluate(() => { const g = window.playnes; g.settings.ionToken = "secret-key"; g.settings.walkStart = true; g.progress.wings = 321; g.saveSettings(false); });
  await settings(a);
  await a.check("#set-heavy");
  await a.fill("#set-left-stick", "8");
  await a.selectOption("#set-wind", "strong");
  const [dl] = await Promise.all([a.waitForEvent("download"), a.click('button:has-text("Save to a file")')]);
  const file = path.join(out, "save.json");
  await dl.saveAs(file);
  const text = fs.readFileSync(file, "utf8"), j = JSON.parse(text);
  check(j.settings?.heavy === true && j.settings.leftStick === 8 && j.settings.wind === "strong", "the file has what was just changed on the page");
  check(j.settings?.walkStart === true, "and the choices made elsewhere (Start outside your playne)");
  check(!/secret|googleKey|ionToken/.test(text), "no map keys in it");
  check(await a.evaluate(() => window.playnes.settings.heavy === false), "making a file doesn't change the game's settings by itself");

  const b = await open();
  await home(b);
  await b.evaluate(() => { window.playnes.settings.ionToken = "own-key"; });
  await settings(b);
  await b.setInputFiles('input[type="file"]', file);
  await b.waitForFunction(() => /Save loaded/.test(document.querySelector(".field-msg[role=status]")?.textContent ?? "") || [...document.querySelectorAll(".field-msg")].some((e) => /Save loaded/.test(e.textContent)), null, { timeout: 15000 }).catch(() => {});
  check(/settings/.test(b.asked ?? ""), `asks first (${b.asked})`);
  check(await b.isChecked("#set-heavy") && (await b.inputValue("#set-left-stick")) === "8", "the page shows them");
  await b.locator('button:has-text("Save to a file")').scrollIntoViewIfNeeded();
  await b.screenshot({ path: path.join(out, "save-1.png") });
  await b.reload();
  await home(b);
  const s = await b.evaluate(() => { const g = window.playnes, s = g.settings; return [s.heavy, s.wind, s.leftStick, s.walkStart, s.ionToken, g.progress.wings]; });
  check(JSON.stringify(s) === '[true,"strong",8,true,"own-key",321]', `kept after a reload, with this device's own key (${JSON.stringify(s)})`);
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
