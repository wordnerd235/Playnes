// Browser check: the photo map in pieces (Mobile). Fast and low across several squares: every one arrives before the
// playne does, the ground is the right height, and nothing is asked for in vain.
//   NEXT=1 node tools/smoke-pieces.cjs <game url> [picture folder]    (Test3 only; needs the live map host, or PHOTOMAPS=<url>)
const { chromium } = require("playwright");
(async () => {
  const [base, out] = process.argv.slice(2);
  if (!process.env.NEXT) return console.log("skipped: Test3 only (NEXT=1)");
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const c = await b.newContext({ viewport: { width: 480, height: 320 } });
  await c.addInitScript(() => { localStorage.setItem("playnes-test3.seeded", "1"); localStorage.setItem("playnes-test3.settings.v1", JSON.stringify({ world: "photo", mapDetail: 4, quality: "low" })); });
  const p = await c.newPage(), errors = [], pieces = new Set();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => { const u = r.url(); if (/\/areas\//.test(u)) { if (r.status() >= 400) errors.push(`${r.status()} ${u.slice(-60)}`); const m = /\/([ht])\/(\w+)\.gz/.exec(u); if (m) pieces.add(m[1] + m[2]); } });
  const u = new URL(base); u.searchParams.set("tier", "low"); if (process.env.PHOTOMAPS) u.searchParams.set("photomaps", process.env.PHOTOMAPS);
  await p.goto(u.toString()); await p.click(".big-go", { force: true }); await p.waitForSelector(".home-grid");
  await p.evaluate(() => { const g = window.playnes, x = g.progress; x.tourDone = x.heliTourDone = true; x.unlockAll = true; x.selectedPlane = "f16"; g.freeSave = null; g.startMission({ kind: "sandbox", airport: "MOB" }); });
  await p.waitForFunction(() => window.playnes.flight?.freeReady);
  const start = await p.evaluate(() => { const f = window.playnes.flight; return Math.abs(f.s.alt - 64.75); });
  // 250 m/s eastward at 150 m, for 40 s.
  await p.evaluate(() => {
    const f = window.playnes.flight, w = window.playnes.world, t0 = performance.now(), L = (window.__low = []);
    window.__fly = setInterval(() => {
      const t = (performance.now() - t0) / 1000, at = { lat: 30.7, lon: -88.33 + (t * 250) / 95700 };
      Object.assign(f.s, { ...at, alt: 210, heading: 90, onGround: false, speed: 250, vs: 0, gamma: 0, pitch: 0, bank: 0 });
      L.push([Math.abs(w.groundHeight(at) - w.runwayGround(at)), w.spike?.terrainZoom?.(at.lat, at.lon) ?? 0]);
    }, 50);
  });
  await p.waitForTimeout(40000);
  const r = await p.evaluate(() => { clearInterval(window.__fly); const d = window.__low.map((x) => x[0]).sort((a, b) => a - b); return { reads: d.length, middle: d[d.length >> 1], late: d[Math.floor(d.length * 0.95)], worst: d[d.length - 1] }; });
  if (out) await p.screenshot({ path: `${out}/pieces.png` });
  await b.close();
  console.log(`start ${start.toFixed(2)} m off the runway; ${[...pieces].filter((x) => x[0] === "h").length} height and ${[...pieces].filter((x) => x[0] === "t").length} tree pieces; drawn ground against the real one: middle ${r.middle.toFixed(1)} m, 95% within ${r.late.toFixed(1)} m, worst ${r.worst.toFixed(1)} m (${r.reads} readings)`);
  const ok = !errors.length && start < 0.5 && pieces.size >= 6 && r.late < 12;
  if (errors.length) console.log("errors:", [...new Set(errors)].slice(0, 5).join(" | "));
  console.log(ok ? "ok" : "FAILED");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log("failed", e.message.slice(0, 300)); process.exit(1); });
