// Dev tool: the cockpit's screens show the flight that is being flown (Test3 only). Reads the picture back from the graphics
// chip and compares it with what was drawn: in the pilot's seat, after the flight changes, after a graphics reset, in another
// playne. Usage: node tools/smoke-livescreens.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  if (!process.env.NEXT) return console.log("ok   (live screens are only in Test3)");
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: "reduce" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => (console.log(`${ok ? "ok  " : "FAIL"} ${msg}`), ok || (failed = true));
  await p.goto(base);
  await p.waitForSelector(".big-go", { timeout: 60000 });
  await p.evaluate(() => document.querySelector(".big-go").click());
  await p.waitForSelector(".home-grid", { timeout: 60000 });
  const start = async (id) => {
    await p.evaluate((id) => {
      const g = window.playnes;
      Object.assign(g.progress, { tourDone: true, heliTourDone: true, tiltTourDone: true, unlockAll: true, selectedPlane: id });
      g.settings.walkStart = false;
      g.freeSave = null;
      g.startMission({ kind: "sandbox", airport: "CLT" });
    }, id);
    await p.waitForFunction((id) => { const f = window.playnes.flight; return f?.ac.id === id && f.freeReady && f.view.model && f.screens; }, id, { timeout: 120000 });
    await p.evaluate(() => { window.playnes.flight.view.mode = "cockpit"; });
  };
  // (On the picture the chip holds now: after a graphics reset it comes back a little later.)
  const drawn = () => p.waitForFunction(() => { const f = window.playnes.flight, S = f.screens, stamp = f.view.model?.pictureStamp?.(); return stamp && stamp === S.stamp && S.on && S.pieces.every((q) => q.last > -Infinity); }, null, { timeout: 60000 }).then(() => true, () => false);
  /** How far the chip's picture is from the canvases (mean difference, 0..255), the middle of each piece. */
  const compare = () => p.evaluate(() => {
    const f = window.playnes.flight, r = window.playnes.world.engine.renderer, gl = r.getContext(), S = f.screens;
    const maps = f.view.model.screens, t = maps[0] ?? maps;
    const tex = r.properties.get(t).__webglTexture, fb = gl.createFramebuffer(), old = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    if (!tex) return { worst: 999, n: 0 };
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let worst = 0, n = 0;
    for (const q of S.pieces) {
      const w = Math.floor(q.s.r.w / 2), h = Math.floor(q.s.r.h / 2), x = Math.floor(q.s.r.w / 4), y = Math.floor(q.s.r.h / 4), a = new Uint8Array(w * h * 4);
      gl.readPixels(q.s.r.x + x, q.s.r.y + y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
      const b = q.pen.c.getImageData(x, y, w, h).data;
      let d = 0;
      for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
      worst = Math.max(worst, d / a.length);
      n++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, old);
    gl.deleteFramebuffer(fb);
    return { worst: Math.round(worst * 10) / 10, n };
  });
  const same = async (when) => { const c = await compare(); check(c.n > 3 && c.worst < 6, `${when}: the panel shows what was drawn (${c.n} screens, largest difference ${c.worst})`); };
  const print = () => p.evaluate(() => window.playnes.flight.screens.pieces.map((q) => q.pen.c.canvas.toDataURL().length + q.pen.c.canvas.toDataURL().slice(-400)).join("|"));

  await start("hondajet");
  check(await drawn(), "every screen is drawn soon after the start");
  await same("on the runway");
  const before = (await print()).split("|");
  await p.evaluate(() => { const f = window.playnes.flight; f.view.mode = "cockpit"; window.__t = setInterval(() => Object.assign(f.s, { alt: 3000, onGround: false, gearDown: false, speed: 170, heading: 222, vs: 0, gamma: 0 }), 30); });
  await p.waitForTimeout(5000);
  const after = (await print()).split("|"), moved = before.filter((v, i) => v !== after[i]).length;
  check(moved >= before.length * 0.7, `in the air the screens change with the flight (${moved} of ${before.length})`);
  await same("in the air");
  await p.screenshot({ path: path.join(out, "livescreens-air.png") });
  await p.evaluate(() => { const x = window.playnes.world.engine.renderer.getContext().getExtension("WEBGL_lose_context"); x.loseContext(); setTimeout(() => x.restoreContext(), 400); });
  await p.waitForTimeout(6000);
  check(await drawn(), "after a graphics reset every screen is drawn again");
  await same("after a graphics reset");
  await p.evaluate(() => clearInterval(window.__t));
  await start("f16");
  check(await drawn(), "another playne: its own screens");
  await same("the F-16");
  await p.screenshot({ path: path.join(out, "livescreens-f16.png") });
  if (errors.length) (failed = true), console.log("FAIL page errors:", [...new Set(errors)].slice(0, 5));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
