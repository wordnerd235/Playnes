// The flying screen at every window size people really have: no button or lever sits on another one (owner's
// list, 1 Jan 2027: the Names button covered the throttle's label in a small window).
// Usage: node tools/smoke-layout.cjs <base-url> <out-dir>   (SHOW=1: a picture of every size)
const { chromium } = require("playwright");
const path = require("path");
const SIZES = [[1920, 1080], [1366, 1024], [1180, 820], [1133, 744], [1024, 768], [1366, 690], [1280, 650], [1280, 600], [1024, 600], [900, 560], [900, 530], [956, 440], [932, 430], [844, 390], [740, 360], [667, 375]];
const PARTS = [".minimap", ".names-btn", ".group-hud-btn", ".lever", ".flap-lever", ".right-controls .hud-btn", ".heli-slide .slide-btn", ".yoke", ".look-pad", ".look-reset", ".getout-btn", ".share-btn", "#hud-help", "#hud-pause", ".hud-instruments > *", ".hud-top > .hud-btn", ".hud-route"];
(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  let failed = false;
  for (const plane of (process.env.PLANES || "latitude,ch47").split(",")) {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce", hasTouch: true });
    await page.goto(base);
    await page.click(".big-go");
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((plane) => { window.playnes.progress.tourDone = true; window.playnes.progress.selectedPlane = plane; window.playnes.startMission({ kind: "sandbox", airport: "TRI" }); }, plane);
    await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.s, null, { timeout: 60000 });
    await page.waitForFunction(() => { const l = document.querySelector(".loading"); return !l || !!l.closest("[hidden]"); }, null, { timeout: 60000 });
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(600);
      const look = () => page.evaluate((PARTS) => {
        document.querySelectorAll(".names-btn, .group-hud-btn").forEach((b) => (b.hidden = false)); // (shown with Google's map, and with friends)
        const all = [];
        for (const sel of PARTS) for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect(), c = getComputedStyle(el);
          if (r.width < 4 || r.height < 4 || c.visibility === "hidden" || c.display === "none" || Number(c.opacity) < 0.1 || all.some((a) => a.el === el)) continue;
          all.push({ el, r, name: (el.id && "#" + el.id) || "." + String(el.className).split(" ").slice(0, 2).join(".") });
        }
        const bad = [];
        for (const a of all) {
          if (a.r.left < -1 || a.r.top < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(`${a.name} off the screen`);
          for (const b of all) {
            if (a === b || a.el.contains(b.el) || b.el.contains(a.el) || all.indexOf(a) > all.indexOf(b)) continue;
            const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if ((a.name === ".minimap" || b.name === ".minimap") && w < 40 && h < 6) continue; // (the map is round: only its box's empty corner)
            if (w > 2 && h > 2) bad.push(`${a.name} on ${b.name} (${Math.round(w)}x${Math.round(h)})`);
          }
        }
        return bad;
      }, PARTS);
      let bad = await look();
      if (bad.length) { await page.waitForTimeout(1500); bad = await look(); } // (the page may still be settling into its new size)
      console.log(`${bad.length ? "FAIL" : "ok  "} ${plane} ${width}x${height} ${bad.join("; ")}`);
      if (bad.length) failed = true;
      if (process.env.SHOW || (width === 900 && height === 560)) await page.screenshot({ path: path.join(out, `layout-${plane}-${width}x${height}.png`) });
    }
    await page.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
