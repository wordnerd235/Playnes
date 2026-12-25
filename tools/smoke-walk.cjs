// Dev tool: get out of the playne in Free Flight, walk around (keyboard), switch views, check the
// playne is solid, then climb back in at the door. Optional second check: the walk-around start.
// Usage: node tools/smoke-walk.cjs <base-url> <out-dir> [airport]
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out, code = "TRI"] = process.argv.slice(2);
  // GOOGLE=1: Google's 3D world (needs the key the cloud network adds; see diag-google.cjs).
  const google = !!process.env.GOOGLE;
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch(google && proxy ? { proxy: { server: proxy, bypass: "127.0.0.1,localhost" } } : {});
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 688 }, reducedMotion: "reduce", hasTouch: true, ...(google ? { extraHTTPHeaders: { referer: "https://wordnerd235.github.io/Playnes/" } } : {}) });
  if (google) {
    await ctx.route(/tile\.googleapis\.com/, (route) => {
      const u = new URL(route.request().url());
      u.searchParams.delete("key");
      route.continue({ url: u.toString() });
    });
    await ctx.addInitScript(() => {
      try {
        const s = JSON.parse(localStorage.getItem("playnes.settings.v1") || "{}");
        Object.assign(s, { world: "google", googleKey: "from-network", perfStats: true });
        localStorage.setItem("playnes.settings.v1", JSON.stringify(s));
      } catch {}
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
    if (!ok) failed = true;
  };
  const shot = (n) => page.screenshot({ path: path.join(out, `walk-${n}.png`) });
  const W = () => page.evaluate(() => {
    const f = window.playnes.flight, w = f && f.walker;
    if (!w) return null;
    const p = w.playne;
    const dn = (w.lat - p.lat) * 111320, de = (w.lon - p.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180);
    const hr = (p.heading * Math.PI) / 180;
    return { lat: w.lat, lon: w.lon, h: w.h, view: w.view, door: w.doorDistance(), x: -(de * Math.cos(hr) - dn * Math.sin(hr)), z: de * Math.sin(hr) + dn * Math.cos(hr), zMin: p.zMin, zMax: p.zMax, r: p.radius, alt: p.alt };
  });
  const hold = async (key, ms) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
  };

  await page.goto(base);
  await page.click(".big-go", { force: true });
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => {
    window.playnes.progress.tourDone = true;
    localStorage.setItem("playnes.freeSave.v1", "");
  });
  await page.click(".home-card.free", { force: true });
  await page.waitForSelector(".airport-grid", { timeout: 10000 });
  check(await page.isVisible(".walk-start"), "Free Flight picker has the start-outside switch");
  await page.click(`.airport-card:has-text('${code}')`, { force: true });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  if (google) await page.waitForSelector(".getout-btn:not([hidden])", { timeout: 60000 }).catch(() => {});
  console.log("info", JSON.stringify(await page.evaluate(() => { const f = window.playnes.flight; return { phase: f.phase, ground: f.s.onGround, speed: f.s.speed, paused: f.paused, thr: f.s.throttle }; })));
  check(await page.isVisible(".getout-btn"), "Get out button shows while stopped on the ground");
  await page.click(".getout-btn", { force: true });
  // (Playnes with a door: it opens and you climb out first.)
  await page.waitForFunction(() => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, { timeout: 60000 });
  await page.waitForTimeout(1000);
  let w = await W();
  check(!!w && w.door < 1.5, `standing at the door (${w && w.door.toFixed(2)} m)`);
  check(!(await page.isVisible(".hud-top")), "flight HUD hidden while walking");
  check(await page.isVisible(".walk-pad"), "walking controls shown");
  check(await page.isVisible(".walk-btn.action:not(.other)"), "Climb in button at the door");
  await shot("1-first-person");

  // Walk forward (away from the playne) for a few seconds.
  const before = w;
  // (Test3: you climb down backwards, and end up facing the playne: turn round first.)
  await page.evaluate(() => { const w = window.playnes.flight.walker; w.yaw = w.heading = (w.playne.heading + 270) % 360; });
  // (Headless drawing can be one frame a second: walk until far enough, up to 60 s.)
  await page.keyboard.down("w");
  await page.waitForFunction((b) => {
    const w = window.playnes.flight.walker;
    return Math.hypot((w.lat - b.lat) * 111320, (w.lon - b.lon) * 111320 * Math.cos((w.lat * Math.PI) / 180)) > 4;
  }, before, { timeout: 60000 }).catch(() => {});
  await page.keyboard.up("w");
  w = await W();
  const moved = Math.hypot((w.lat - before.lat) * 111320, (w.lon - before.lon) * 111320 * Math.cos((w.lat * Math.PI) / 180));
  check(moved > 1, `walks with W (${moved.toFixed(1)} m)`);
  check(Math.abs(w.h - before.h) < 3, `stays on the ground (${(w.h - before.h).toFixed(2)} m)`);
  check(!(await page.isVisible(".walk-btn.action:not(.other)")), "no Climb in button away from the door");
  await shot("2-walked");

  // Over-the-shoulder view, turn around with the arrows.
  await page.keyboard.press("c");
  await page.waitForTimeout(500);
  w = await W();
  check(w.view === "third", "C switches to over-the-shoulder view");
  await hold("ArrowLeft", 2500);
  await page.waitForTimeout(800);
  await shot("3-third-person");

  // Walk straight into the side of the playne: it is solid.
  await page.evaluate(() => {
    const f = window.playnes.flight, w = f.walker, p = w.playne;
    // Stand 4 m out on its left, level with the middle of the fuselage, facing it.
    const hr = (p.heading * Math.PI) / 180, z = (p.zMin + p.zMax) / 2, x = p.radius + 4;
    const right = -x;
    w.lat = p.lat + (z * Math.cos(hr) - right * Math.sin(hr)) / 111320;
    w.lon = p.lon + (z * Math.sin(hr) + right * Math.cos(hr)) / (111320 * Math.cos((p.lat * Math.PI) / 180));
    w.yaw = (p.heading + 90) % 360;
    w.view = "third";
  });
  await page.keyboard.down("w");
  await page.waitForFunction(() => {
    const f = window.playnes.flight, w = f.walker, p = w.playne;
    const dn = (w.lat - p.lat) * 111320, de = (w.lon - p.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180);
    const hr = (p.heading * Math.PI) / 180;
    return Math.abs(-(de * Math.cos(hr) - dn * Math.sin(hr))) < p.radius + 0.5;
  }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.keyboard.up("w");
  w = await W();
  const inside = Math.abs(w.x) < w.r && w.z > w.zMin && w.z < w.zMax;
  check(!inside && Math.abs(w.x) < w.r + 0.5, `walks up to the playne but not into it (x ${w.x.toFixed(2)} m, radius ${w.r.toFixed(2)})`);
  await shot("4-at-playne");

  // Back to the door and climb in with E.
  await page.evaluate(() => {
    const w = window.playnes.flight.walker, p = w.playne;
    const hr = (p.heading * Math.PI) / 180, right = -(p.door.x + 0.5);
    w.lat = p.lat + (p.door.z * Math.cos(hr) - right * Math.sin(hr)) / 111320;
    w.lon = p.lon + (p.door.z * Math.sin(hr) + right * Math.cos(hr)) / (111320 * Math.cos((p.lat * Math.PI) / 180));
  });
  await page.waitForTimeout(1200);
  check(await page.isVisible(".walk-btn.action:not(.other)"), "Climb in button back at the door");
  await page.keyboard.press("e");
  const climbed = await page.waitForFunction(() => !window.playnes.flight.walker, null, { timeout: 90000 }).then(() => true, () => false);
  if (!climbed) console.log("info", JSON.stringify(await page.evaluate(() => { const w = window.playnes.flight.walker; return { where: w.where, label: w.actionLabel(), door: w.doorDistance() }; })));
  check(climbed, "E climbs back in");
  await page.waitForTimeout(1000);
  check(await page.isVisible(".hud-top"), "flight HUD back");
  check(!(await page.isVisible(".walk-pad")), "walking controls gone");
  await shot("5-back-in");

  // Jump and the pause menu while walking.
  await page.click(".getout-btn", { force: true });
  await page.waitForFunction(() => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const h0 = (await W()).h;
  await page.keyboard.down(" ");
  await page.waitForTimeout(400);
  await page.keyboard.up(" ");
  const hj = await page.evaluate(() => window.playnes.flight.walker.h);
  check(hj > h0 + 0.05, `Space jumps (${(hj - h0).toFixed(2)} m up)`);
  await page.click(".walk-btn.small[aria-label=Pause]", { force: true });
  await page.waitForTimeout(500);
  check(await page.isVisible(".pause-overlay"), "pause from the walking controls");
  await page.click(".pause-overlay [data-a=go]", { force: true });
  await page.waitForTimeout(500);
  check(!(await page.isVisible(".pause-overlay")), "Keep flying closes the pause menu");
  check(await page.evaluate(() => !!window.playnes.flight.walker && !window.playnes.flight.paused), "still walking after pause");

  if (google) {
    // Walk a while and report how often the ground is measured (each reading costs a render).
    await page.keyboard.press("c");
    await hold("w", 15000);
    const stats = await page.evaluate(() => document.querySelector(".perf-stats")?.textContent || "");
    const m = stats.match(/ground reads ([0-9.]+)\/s/);
    console.log(`info ground reads while walking: ${m ? m[1] : "?"}/s`);
    await shot("6-google-walk");
  }
  // The walk-around start: switch it on and start a new Free Flight; you begin outside.
  await page.click(".walk-btn.small[aria-label=Pause]", { force: true });
  await page.waitForTimeout(500);
  await page.click(".pause-overlay [data-a=home]", { force: true });
  await page.waitForSelector(".home-grid", { timeout: 30000 });
  await page.evaluate(() => localStorage.setItem("playnes.freeSave.v1", ""));
  await page.evaluate(() => { window.playnes.freeSave = null; });
  await page.click(".home-card.free", { force: true });
  await page.waitForSelector(".walk-start", { timeout: 10000 });
  await page.click(".walk-start", { force: true });
  check(await page.evaluate(() => window.playnes.settings.walkStart === true), "start-outside switch turns on");
  await page.click(`.airport-card:has-text('${code}')`, { force: true });
  const outside = await page.waitForFunction(() => window.playnes.flight && !!window.playnes.flight.walker, null, { timeout: 120000 }).then(() => true, () => false);
  check(outside, "a new Free Flight starts outside, beside the playne");
  await shot("7-walk-start");
  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
