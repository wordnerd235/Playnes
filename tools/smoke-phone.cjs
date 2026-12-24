// Browser check: the size of buttons and text on a phone (owner, 24 Dec 2026: too crowded in the Home Screen app, which has
// no page zoom). Smaller by itself on a phone, nothing over anything else at any size, the setting works at once and
// is kept, turning the phone is fine, a tablet stays as it was, and the 3D picture keeps its number of pixels.
// Usage: node tools/smoke-phone.cjs <base-url> <out-dir>   (Test2 and Test3)
const { chromium, devices } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const errors = [];
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const open = async (device) => {
    const page = await (await browser.newContext({ ...devices[device], reducedMotion: "reduce" })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    return page;
  };
  const size = (page) => page.evaluate(() => ({ w: innerWidth, h: innerHeight, k: +(screen.width / innerWidth).toFixed(3), scale: +visualViewport.scale.toFixed(2) }));
  const page = await open("iPhone 13 landscape");
  await page.waitForTimeout(400);
  const s0 = await size(page);
  check(s0.w === 1000, `a phone: 75% by itself (${JSON.stringify(s0)})`);
  await page.setViewportSize({ width: 390, height: 664 });
  await page.waitForTimeout(400);
  const up = await size(page);
  await page.setViewportSize({ width: 750, height: 342 });
  await page.waitForTimeout(400);
  const back = await size(page);
  check(up.w === 520 && back.w === 1000, `turning it and back (${up.w}, ${back.w} wide)`);
  await page.tap(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, "phone-home.png") });
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = true; g.progress.selectedPlane = "g700"; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight?.freeReady && window.playnes.screens.root.hidden, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  // (What the engine aims for, in real screen points: this computer is so slow that the automatic resolution steps in.)
  const pixels = () => page.evaluate(() => { const e = window.playnes.world.engine, r = e.realSize; return [Math.round(r.w), Math.round(r.h), +(e.resolution / e.pageZoom).toFixed(2)]; });
  const px = {};
  for (const k of [0.75, 1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
    await page.evaluate((k) => { const g = window.playnes; g.settings.uiSize = k; g.saveSettings(false); }, k);
    await page.waitForTimeout(900);
    px[k] = await pixels();
    const over = await page.evaluate(() => {
      const els = [...document.querySelectorAll(".hud button, .hud canvas, .hud [class*=lever], .hud [class*=box], .hud [class*=yoke]")].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 8);
      const top = els.filter((e) => !els.some((o) => o !== e && o.contains(e)));
      const bad = [];
      for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
        const a = top[i].getBoundingClientRect(), b = top[j].getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 6 && h > 6) bad.push(`${top[i].className} / ${top[j].className} ${Math.round(w)}x${Math.round(h)}`);
      }
      return { n: top.length, bad };
    });
    if (k < 0.85) check(over.bad.length === 0, `${k * 100}%: nothing over anything else (${over.n} things${over.bad.length ? "; " + over.bad.join(", ") : ""})`);
    else console.log(`info ${k * 100}%: ${over.bad.join(", ") || "nothing overlaps"}`);
    await page.screenshot({ path: path.join(out, `phone-fly-${k * 100}.png`) });
  }
  const v = Object.values(px);
  check(v.every((r) => Math.abs(r[0] - v[0][0]) < 3 && Math.abs(r[1] - v[0][1]) < 3 && r[2] >= 0.59 && r[2] <= 1.01), `the 3D picture is as big and as sharp (${Object.entries(px).map(([k, r]) => `${k}: ${r.join(" ")}`).join(", ")})`);

  // The setting on its page, and after a reload.
  await page.evaluate(() => { const g = window.playnes; g.settings.uiSize = 0; g.saveSettings(false); g.endFlight(); g.screens.parentCorner(() => g.screens.home()); });
  await page.waitForTimeout(500);
  await page.locator("#set-uisize").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(out, "phone-setting.png") });
  await page.selectOption("#set-uisize", "0.6");
  await page.locator(".parent-actions .btn.primary").tap();
  await page.waitForTimeout(500);
  const now = await size(page);
  await page.reload();
  await page.waitForTimeout(500);
  const later = await size(page);
  check(now.scale === 0.6 && later.scale === 0.6, `60% picked: at once, and after a reload (${now.scale}, ${later.scale})`);

  // Another page starts at its top, also from a page that was scrolled down.
  await page.tap(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  const tops = await page.evaluate(() => {
    const s = window.playnes.screens, at = [];
    s.parentCorner(() => s.home()); s.root.scrollTop = 400; at.push(s.root.scrollTop);
    s.hangar(); at.push(s.root.scrollTop);
    s.root.scrollTop = 200; s.hangar(); at.push(s.root.scrollTop);
    return at;
  });
  check(tops[0] > 100 && tops[1] === 0 && tops[2] > 100, `a new page starts at the top, the same one stays put (${tops})`);

  const tab = await open("iPad Pro 11 landscape");
  const t = await size(tab);
  check(t.scale === 1 && t.w === 1194, `a tablet stays as it was (${JSON.stringify(t)})`);
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
