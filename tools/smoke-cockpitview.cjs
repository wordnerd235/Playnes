// Browser check: the F-16's cockpit view stays put in the cockpit through steep turns, and the green figures stay on
// their glass, straight ahead and looking aside (owner, 26 Dec 2026: "a glitch of a zoomed green HUD").
// Usage: node tools/smoke-cockpitview.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = true; g.settings.walkStart = false; g.progress.selectedPlane = "f16"; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight?.freeReady && window.playnes.flight.view.model, null, { timeout: 90000 });
  // Held in one attitude: each frame is flown as usual, then the playne is put back in it.
  const look = async (name, o) => {
    await page.evaluate((o) => {
      const f = window.playnes.flight, v = f.view;
      Object.assign(f.s, { alt: 1500, onGround: false, gearDown: false, speed: 230, heading: o.heading, bank: o.bank, pitch: o.pitch, gamma: 0 });
      v.mode = "cockpit"; v.lookEase = null; v.lookYaw = o.yaw; v.lookPitch = o.look;
      window.playnes.paused = false;
      v.update(f.s, 0, { roll: 0, pitch: 0, yaw: 0 }, null); v.updateCamera(f.s, 0); f.updateCockpit();
    }, o);
    const r = await page.evaluate(() => {
      const f = window.playnes.flight, v = f.view, cam = v.world.engine.camera, m = v.model.modelMatrix, hud = v.hudOnScreen();
      const seen = (x, y, z) => { const at = (i) => m[i] * z + m[i + 4] * x + m[i + 8] * y + m[i + 12]; return cam.toScreen({ x: at(0), y: at(1), z: at(2) }); };
      const el = document.querySelector(".hud-glass"), b = el.getBoundingClientRect(), a = seen(0, 2.79, 4.08);
      return { sill: seen(0, 2.5, 4.4), hidden: el.hidden, size: [b.width, b.height], off: a ? Math.hypot(b.x + b.width / 2 - a.x, b.y + b.height / 2 - a.y) : null, half: hud?.half ?? null };
    });
    await page.screenshot({ path: path.join(out, `cockpitview-${name}.png`) });
    return r;
  };
  const near = (a, b) => a && b && Math.hypot(a.x - b.x, a.y - b.y) < 1.5;
  for (const [say, yaw, tilt] of [["ahead", 0, 0], ["aside", 35, -12]]) {
    const level = await look(`${say}-level`, { heading: 60, bank: 0, pitch: 2, yaw, look: tilt }), turn = await look(`${say}-turn`, { heading: 200, bank: 80, pitch: 8, yaw, look: tilt });
    check(near(level.sill, turn.sill), `looking ${say}: the cockpit stays put on screen in an 80-degree turn (${JSON.stringify([level.sill, turn.sill])})`);
    check(!turn.hidden && turn.off < (yaw ? 60 : 3), `the green figures stay on the glass (${JSON.stringify(turn)})`);
  }
  for (const yaw of [-60, 75, 88, 100]) {
    const r = await look(`side${yaw}`, { heading: 200, bank: -75, pitch: 5, yaw, look: 0 });
    check(r.hidden || Math.max(...r.size) < 700, `looking ${yaw} degrees aside: no blown-up figures (${r.hidden ? "hidden" : r.size.map(Math.round)})`);
  }
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
