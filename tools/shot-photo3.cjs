// Dev tool: pictures of the photo map in Test2 or Test3 (three.js), from a held Free Flight at given spots.
// Usage: node tools/shot-photo3.cjs <base-url> <out-dir> <name=lat,lon,altM,heading,airport[,pitch]> ...
// Env: WORLD=photo|google|basic, PHOTOMAPS=<url of the map host>, SCALE=1|2, WAIT=<seconds per picture, default 14>.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
(async () => {
  const [base, out, ...spots] = process.argv.slice(2), world = process.env.WORLD || "photo";
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const c = await b.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: +(process.env.SCALE || 1), reducedMotion: "reduce", extraHTTPHeaders: { referer: "https://wordnerd235.github.io/Playnes/" } });
  await c.route(/tile\.googleapis\.com/, (r) => { const u = new URL(r.request().url()); u.searchParams.delete("key"); r.continue({ url: u.toString() }); });
  await c.addInitScript((world) => { for (const k of ["playnes-test3", "playnes-test2"]) { localStorage.setItem(k + ".seeded", "1"); localStorage.setItem(k + ".settings.v1", JSON.stringify({ world, googleKey: world === "google" ? "from-network" : "", mapDetail: 4, quality: "high" })); } }, world);
  const p = await c.newPage(); p.setDefaultTimeout(60000);
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("requestfailed", (r) => errors.push("failed " + r.url().slice(0, 120))); p.on("response", (r) => { if (r.status() >= 400) errors.push(r.status() + " " + r.url().slice(0, 140)); });
  const u = new URL(base); u.searchParams.set("tier", process.env.TIER || "high"); if (process.env.PHOTOMAPS) u.searchParams.set("photomaps", process.env.PHOTOMAPS);
  await p.goto(u.toString()); await p.click(".big-go", { force: true }); await p.waitForSelector(".home-grid");
  for (const s of spots) {
    const [name, rest] = s.split("="), [lat, lon, alt, heading, airport, pitch = "0"] = rest.split(",");
    await p.evaluate(([airport]) => { const g = window.playnes, x = g.progress; g.endFlight(); x.tourDone = x.heliTourDone = true; x.unlockAll = true; x.selectedPlane = "c172"; g.freeSave = null; g.startMission({ kind: "sandbox", airport }); }, [airport]);
    await p.waitForFunction((a) => window.playnes.flight?.freeReady, airport);
    if (lat) await p.evaluate(([lat, lon, alt, heading, pitch]) => { clearInterval(window.__h); const s = window.playnes.flight.s, set = () => Object.assign(s, { lat, lon, alt, onGround: false, speed: 60, heading, pitch, bank: 0, vs: 0, gearDown: true, flaps: 0 }); set(); window.playnes.flight.view.resetCameraHeading(heading); window.__h = setInterval(set, 5); }, [+lat, +lon, +alt, +heading, +pitch]);
    await p.addStyleTag({ content: ".hud, .hud *, .test-badge { visibility: hidden !important }" });
    await p.waitForTimeout(1000 * (process.env.WAIT || 14)); await p.screenshot({ path: path.join(out, name + ".png") });
    console.log(name, await p.evaluate(() => window.playnes.world.perfStats?.().slice(0, 260)));
    await p.evaluate(() => clearInterval(window.__h));
  }
  if (errors.length) console.log("ERRORS", [...new Set(errors)].slice(0, 6).join(" | "));
  await b.close();
})().catch((e) => { console.log("failed", e.message.slice(0, 300)); process.exit(1); });
