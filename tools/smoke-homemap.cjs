// Smoke test: the cartoon map behind the menus while the flying map is a heavy one.
// Starts with the photo map (no key needed), checks the menus show the cartoon world, a Free
// Flight shows the photo world, and going home shows the cartoon world again.
// Test3 has a picture behind the menus instead, and no map there at all (owner, 28 Dec 2026).
// Usage: node tools/smoke-homemap.cjs <base-url> <out-dir>   (PHOTOMAPS=<map host> optional)
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

(async () => {
  const [base, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    proxy: (process.env.HTTPS_PROXY || process.env.https_proxy) ? { server: process.env.HTTPS_PROXY || process.env.https_proxy, bypass: "127.0.0.1,localhost" } : undefined,
  });
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => {
    localStorage.setItem("playnes.settings.v1", JSON.stringify({ world: "photo", clouds: false, quality: "high" }));
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const url = new URL(base);
  if (process.env.PHOTOMAPS) url.searchParams.set("photomaps", process.env.PHOTOMAPS);
  await page.goto(url.toString());
  for (let i = 0; i < 60 && !(await page.$(".home-grid")); i++) {
    await page.click(".big-go", { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(2000);
  }
  const picture = await page.evaluate(() => !!document.querySelector(".menu-picture"));
  let fails = 0;
  const check = (ok, what) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) fails++;
  };
  const state = () =>
    page.evaluate(() => {
      const g = window.playnes;
      const shown = (w) => !!w && w.debug.shown();
      return { fly: g.world?.kind, home: g.homeWorld?.kind, flyShown: shown(g.world), homeShown: shown(g.homeWorld) };
    });
  await page.waitForTimeout(6000);
  const pictureOn = () => page.evaluate(() => { const e = document.querySelector(".menu-picture"), r = e.getBoundingClientRect(); return e.style.display !== "none" && r.width >= innerWidth && r.height >= innerHeight && document.elementsFromPoint(innerWidth / 2, innerHeight - 4).includes(e) && performance.getEntriesByType("resource").some((q) => q.name.includes("/menu/evening") && q.decodedBodySize > 50000); });
  let s = await state();
  if (picture) check(s.fly === "photo" && !s.home && !s.flyShown && (await pictureOn()), `menus: the picture shows, the ${s.fly} map is asleep, no map for the menus (${s.home})`);
  else {
    check(s.fly === "photo" && s.home === "cartoon", `menus: flying map ${s.fly}, menu map ${s.home}`);
    check(s.homeShown && !s.flyShown, "menus show the cartoon map, the photo map is asleep");
  }
  await page.screenshot({ path: path.join(out, "1-home.png") });
  await page.evaluate(() => {
    const g = window.playnes;
    g.progress.tourDone = true;
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
  });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase !== "loading", null, { timeout: 180000 }).catch(() => {});
  await page.waitForTimeout(8000);
  s = await state();
  check(s.flyShown && !s.homeShown && !(picture && (await pictureOn())), "flying shows the photo map, and nothing of the menus'");
  await page.screenshot({ path: path.join(out, "2-flying.png") });
  await page.evaluate(() => {
    window.playnes.endFlight();
    window.playnes.screens.home();
  });
  await page.waitForTimeout(5000);
  s = await state();
  if (picture) check(!s.home && !s.flyShown && (await pictureOn()), "back home: the picture again, no map loaded for it");
  else check(s.homeShown && !s.flyShown, "back home: cartoon map again");
  await page.screenshot({ path: path.join(out, "3-home-again.png") });
  check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(" | ")}`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
