// Dev tool: pictures of the photo map (public-data patches, test) or another map, from a
// paused Free Flight at given spots, for side-by-side comparisons.
// Usage: node tools/shot-photo.cjs <base-url> <out-dir> <name=lat,lon,altM,heading[,airport]> ...
// Env: WORLD=photo|google|basic (default photo); PHOTOMAPS=<url of the map host, default the
// game's own>. Google needs the key injected by the network (see tools/diag-google.cjs).
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

(async () => {
  const [base, out, ...spots] = process.argv.slice(2);
  const world = process.env.WORLD || "photo";
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    proxy: (process.env.HTTPS_PROXY || process.env.https_proxy) ? { server: process.env.HTTPS_PROXY || process.env.https_proxy, bypass: "127.0.0.1,localhost" } : undefined,
  });
  const ctx = await browser.newContext({
    viewport: { width: 1180, height: 820 },
    reducedMotion: "reduce",
    extraHTTPHeaders: { referer: "https://wordnerd235.github.io/Playnes/" },
  });
  await ctx.route(/tile\.googleapis\.com/, (route) => {
    const u = new URL(route.request().url());
    u.searchParams.delete("key");
    route.continue({ url: u.toString() });
  });
  await ctx.addInitScript((world) => {
    try {
      const s = JSON.parse(localStorage.getItem("playnes.settings.v1") || "{}");
      Object.assign(s, { world, googleKey: world === "google" ? "from-network" : s.googleKey || "", clouds: false, quality: "high" });
      localStorage.setItem("playnes.settings.v1", JSON.stringify(s));
    } catch {}
  }, world);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text().slice(0, 200)); });
  const url = new URL(base);
  if (process.env.PHOTOMAPS) url.searchParams.set("photomaps", process.env.PHOTOMAPS);
  await page.goto(url.toString());
  for (let i = 0; i < 60 && !(await page.$(".home-grid")); i++) {
    await page.click(".big-go", { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(2000);
  }
  const kind = await page.evaluate(() => window.playnes.worldKind);
  console.log("map:", kind, await page.evaluate(() => window.playnes.worldNote));
  for (const spot of spots) {
    const [name, rest] = spot.split("=");
    const [lat, lon, alt, heading, airport = "TRI"] = rest.split(",");
    await page.evaluate(({ lat, lon, alt, heading, airport, kind }) => {
      const g = window.playnes;
      g.progress.tourDone = true;
      localStorage.setItem("playnes.freeSave.v1", "");
      g.freeSave = null;
      if (g.flight) g.endFlight();
      g.startMission({ kind: "sandbox", airport, resume: { v: 1, aircraft: "c172", airport, worldKind: kind, refHeight: 0, lat: +lat, lon: +lon, alt: +alt, heading: +heading, pitch: 0, bank: 0, gamma: 0, speed: 55, vs: 0, throttle: 0.75, flaps: 0, gearDown: true, onGround: false, navTarget: airport, landedAt: null, from: airport, savedAt: Date.now() } });
    }, { lat, lon, alt, heading, airport, kind });
    await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 180000 });
    // Let the ground and buildings finish loading (paused: the view holds still).
    const t0 = Date.now();
    for (let i = 0; i < 90; i++) {
      await page.waitForTimeout(2000);
      const done = await page.evaluate(() => {
        const sc = window.playnes.world.widget.scene;
        const sets = sc.primitives._primitives.filter((p) => p && p.statistics && "numberOfPendingRequests" in p.statistics);
        return (!sc.globe || sc.globe.tilesLoaded) && sets.every((t) => t.tilesLoaded);
      });
      if (done && i > 2) break;
    }
    if (process.env.NOBLD) await page.evaluate(() => window.playnes.world.widget.scene.primitives._primitives.forEach((p) => { if (p && p.statistics && "numberOfPendingRequests" in p.statistics) p.show = false; }));
    await page.evaluate(() => document.querySelectorAll("body > *:not(#world)").forEach((e) => (e.style.visibility = "hidden")));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(out, `${name}-${world}.png`) });
    await page.evaluate(() => document.querySelectorAll("body > *:not(#world)").forEach((e) => (e.style.visibility = "")));
    console.log(name, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  console.log("errors:", errors.slice(0, 8));
  await browser.close();
})();
