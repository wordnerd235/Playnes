// Takes the picture behind Test3's menus (public-next/menu/*.webp) in the game itself: a playne over the photo map
// (public pictures of the US government: Google's may not be kept in a picture). Nothing is drawn faster than here.
//   node tools/menu-picture.cjs <address of a Test3 build> <out.png>
// SHOT: JSON {lat, lon, alt, hdg, bank, plane, tod, cam: [bearing from the playne's nose, metres away, metres up], aim: [degrees right, degrees up], fov, w, h, dpr}
const { chromium } = require("playwright");
(async () => {
  const [base, out] = process.argv.slice(2);
  const S = { lat: 36.42, lon: -82.25, alt: 2300, hdg: 60, bank: -6, plane: "global8000", tod: "sunset", cam: [150, 60, 14], aim: [0, 8], fov: 0, w: 1366, h: 910, dpr: 1, ...JSON.parse(process.env.SHOT || "{}") };
  const proxy = process.env.HTTPS_PROXY;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], proxy: proxy ? { server: proxy, bypass: "127.0.0.1,localhost" } : undefined });
  const c = await b.newContext({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr, extraHTTPHeaders: {} });
  await c.addInitScript((tod) => {
    localStorage.setItem("playnes-test3.seeded", "1");
    localStorage.setItem("playnes-test3.settings.v1", JSON.stringify({ world: "photo", clouds: true, cloudStyle: "full", timeOfDay: tod, mapDetail: 5, solo: true }));
  }, S.tod);
  const p = await c.newPage(), errs = [];
  p.setDefaultTimeout(110000);
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
  await p.goto(base + "?tier=" + (S.tier || "high"));
  await p.click(".big-go", { force: true });
  await p.waitForSelector(".home-grid");
  await p.evaluate((S) => {
    const g = window.playnes, x = g.progress;
    x.tourDone = x.heliTourDone = x.unlockAll = true;
    x.selectedPlane = S.plane;
    g.freeSave = null;
    g.startMission({ kind: "sandbox", airport: "TRI" });
  }, S);
  await p.waitForFunction(() => window.playnes.flight && window.playnes.flight.freeReady);
  await p.addStyleTag({ content: ".screens, .hud, .hud *, #hud, .place-name, .t2-credits, .test-badge, #test-badge, [class*=badge], .label-layer, .labels { visibility: hidden !important }" });
  await p.evaluate((S) => {
    const e = window.playnes.world.engine, s = window.playnes.flight.s, R = Math.PI / 180;
    e.setAutoResolution(false);
    e.onFrameTime = () => {};
    e.setResolutionScale(S.res || 0.4, true);
    const ecef = (lat, lon, h) => { const a = 6378137, k = 6.69437999014e-3, n = a / Math.sqrt(1 - k * Math.sin(lat * R) ** 2); return { x: (n + h) * Math.cos(lat * R) * Math.cos(lon * R), y: (n + h) * Math.cos(lat * R) * Math.sin(lon * R), z: (n * (1 - k) + h) * Math.sin(lat * R) }; };
    const hold = () => Object.assign(s, { lat: S.lat, lon: S.lon, alt: S.alt, onGround: false, speed: 180, heading: S.hdg, pitch: 2, bank: S.bank, vs: 0, gearDown: false, flaps: 0 });
    setInterval(hold, 5);
    e.onPreUpdate(() => {
      hold();
      const br = S.hdg + S.cam[0], d = S.cam[1], lat = S.lat + (d * Math.cos(br * R)) / 111320, lon = S.lon + (d * Math.sin(br * R)) / (111320 * Math.cos(S.lat * R));
      e.camera.setViewHpr(ecef(lat, lon, S.alt + S.cam[2]), (br + 180 + S.aim[0]) * R, (-Math.atan2(S.cam[2], d) / R + S.aim[1]) * R, 0);
      if (S.fov) { e.cam.fov = S.fov; e.cam.updateProjectionMatrix(); }
    });
  }, S);
  await p.waitForTimeout((S.wait || 25) * 1000);
  await p.evaluate((S) => window.playnes.world.engine.setResolutionScale(S.full || 1, true), S);
  await p.waitForTimeout((S.last || 12) * 1000);
  await p.screenshot({ path: out, timeout: 110000 });
  console.log(out, errs.slice(0, 3));
  await b.close();
})().catch((e) => { console.log("failed", e.message.slice(0, 300)); process.exit(1); });
