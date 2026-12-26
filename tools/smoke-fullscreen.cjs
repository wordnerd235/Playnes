// Dev tool: full screen comes back on the next tap after Safari drops it on a downward swipe,
// but stays off after leaving it on purpose.
// Usage: node tools/smoke-fullscreen.cjs <base-url>
const { chromium } = require("playwright");

(async () => {
  const [base] = process.argv.slice(2);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  let failed = false;
  const check = (ok, msg) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
    if (!ok) failed = true;
  };
  // Wait (up to 4 s) for full screen to settle into the expected state; returns the state.
  const settle = async (want) => {
    await page.waitForFunction((w) => !!document.fullscreenElement === w, want, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(400);
    return page.evaluate(() => !!document.fullscreenElement);
  };
  const swipeDown = () =>
    page.evaluate(() => {
      const t = (y) => new Touch({ identifier: 1, target: document.body, clientX: 400, clientY: y });
      document.body.dispatchEvent(new TouchEvent("touchstart", { touches: [t(200)], bubbles: true }));
      document.body.dispatchEvent(new TouchEvent("touchmove", { touches: [t(320)], bubbles: true }));
      // What Safari does on that swipe. (Returns how long it took to be seen: see below.)
      const at = performance.now();
      return new Promise((done) => {
        document.addEventListener("fullscreenchange", () => done(performance.now() - at), { once: true });
        void document.exitFullscreen();
      });
    });
  await page.goto(base);
  // The start button only works once the game has loaded: tap until the home screen opens.
  for (let i = 0; i < 30 && !(await page.$(".home-grid")); i++) {
    await page.tap(".big-go").catch(() => {});
    await page.waitForTimeout(2000);
  }
  await page.waitForSelector(".home-grid", { timeout: 10000 });
  await page.tap(".fs-btn");
  check(await settle(true), "full screen button enters full screen");
  await page.waitForTimeout(1500); // (the page itself hears of it a little later than we do)
  // The game counts it as a swipe only if full screen ends within 1.5 s. This computer, drawing without a
  // graphics chip, sometimes takes longer: then do it over.
  for (let i = 0; i < 4 && (await swipeDown()) > 1400; i++) {
    await page.tap(".fs-btn");
    await settle(true);
    await page.waitForTimeout(1500);
  }
  check(!(await settle(false)), "a downward swipe dropped full screen (as Safari does)");
  await page.tap(".screen-title");
  check(await settle(true), "the next tap brings full screen back");
  await page.tap(".fs-btn");
  check(!(await settle(false)), "the button leaves full screen");
  await page.tap(".screen-title");
  await page.waitForTimeout(1500);
  check(!(await settle(false)), "left on purpose: a tap doesn't bring it back");
  // The Home Screen app: the solid, really painted bar iPadOS looks for at the top; the button works there too.
  check(!(await page.$(".ios-top-bar")), "no bar at the top in a normal page");
  const app = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: "reduce" });
  await app.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const home = await app.newPage();
  await home.goto(base);
  await home.waitForSelector(".ios-top-bar", { state: "attached", timeout: 30000 });
  const bar = await home.evaluate(() => {
    const e = document.querySelector(".ios-top-bar"), r = e.getBoundingClientRect(), c = getComputedStyle(e);
    const under = document.elementFromPoint(innerWidth / 2, 4);
    return { ok: c.position === "fixed" && r.top === 0 && r.width >= innerWidth * 0.9 && r.height > 10 && c.backgroundColor === "rgb(18, 62, 107)" && c.backgroundClip !== "text", found: under === e };
  });
  check(bar.ok && bar.found, `Home Screen app: a solid bar for iPadOS at the top ${JSON.stringify(bar)}`);
  for (let i = 0; i < 30 && !(await home.$(".home-grid")); i++) {
    await home.tap(".big-go").catch(() => {});
    await home.waitForTimeout(1000);
  }
  await home.tap(".fs-btn");
  await home.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 4000 }).then(() => check(true, "Home Screen app: the full screen button works"), () => check(false, "Home Screen app: the full screen button works"));
  await home.screenshot({ path: process.argv[3] ? `${process.argv[3]}/fs-app.png` : "/dev/null", type: "png" }).catch(() => {});
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
