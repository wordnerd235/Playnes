// Dev tool: is your own pilot in the picture, inside every playne, in the third-person view?
// Stands up in flight, stands at several places looking four ways, and compares each picture with
// the same one without the pilot: how much of the picture is pilot, and whether the head is drawn.
// Usage: node tools/smoke-third.cjs <base-url> <out-dir> <ids...>     (NOSHOTS=1 for numbers only)
const { chromium } = require("playwright");
const { mkdirSync } = require("fs");
const path = require("path");

(async () => {
  const [base, out, ...ids] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  if (!ids.length) ids.push("pc12", "ch47", "global8000"); // (a small cabin, a wide one, a long one; the F-16 and Cessna have none to walk in)
  const browser = await chromium.launch();
  let failed = false;
  for (const id of ids) {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 300 }, reducedMotion: "reduce", hasTouch: true });
    const page = await ctx.newPage(), errors = [];
    page.setDefaultTimeout(90000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid");
    await page.evaluate((id) => {
      const p = window.playnes.progress;
      p.tourDone = p.heliTourDone = true;
      if (!p.planes.includes(id)) p.planes.push(id);
      p.selectedPlane = id;
      localStorage.setItem("playnes.freeSave.v1", ""); window.playnes.freeSave = null;
    }, id);
    await page.evaluate(() => window.playnes.startMission({ kind: "sandbox", airport: "TRI" })); // (the cards don't fit in so small a window)
    await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free");
    await page.waitForTimeout(1500);
    await page.evaluate((heli) => {
      const f = window.playnes.flight, s = f.s;
      s.onGround = false; s.alt += heli ? 60 : 900; s.speed = heli ? 0 : 90; s.vs = s.pitch = s.bank = 0; s.gearDown = heli;
      f.d.controls.setThrottle(heli ? 0.5 : 0.7, false);
    }, id === "ch47");
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.playnes.flight.getOut());
    const up = await page.waitForFunction(() => { const w = window.playnes.flight.walker; return w && w.where === "cabin" && w.actor && w.actor.model; }).then(() => true, () => false);
    if (!up) { console.log(`FAIL ${id}: never stood up`); failed = true; await ctx.close(); continue; }
    await page.addStyleTag({ content: "body > *:not(canvas) .hud, .hud, .walk-pad, .banner { visibility: hidden !important }" });
    const spots = await page.evaluate(() => {
      const fl = window.playnes.flight.walker.link.cabin.floors.filter((f) => f[6] !== 2), z0 = Math.min(...fl.map((f) => f[2])), z1 = Math.max(...fl.map((f) => f[3]));
      const at = (z) => { const f = fl.filter((q) => z >= q[2] - 0.01 && z <= q[3] + 0.01).sort((a, b) => a[4] - b[4])[0]; return f ? [(f[0] + f[1]) / 2, f[4], z] : null; };
      return [0.03, 0.25, 0.5, 0.75, 0.97].map((t) => at(z0 + (z1 - z0) * t)).filter(Boolean);
    });
    const row = [];
    let n = 0;
    for (const spot of spots) for (const yaw of [0, 90, 180, 270]) {
      await page.evaluate(([spot, yaw]) => { const w = window.playnes.flight.walker; w.view = "third"; w.local = [...spot]; w.yaw = w.heading = yaw; w.pitch = 0; w.actor.show = true; }, [spot, yaw]);
      await page.waitForTimeout(250);
      const res = await page.evaluate(async () => {
        const w = window.playnes.flight.walker, cv = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0], W = 160, H = 100;
        const grab = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => {
          const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
          const e = window.playnes.flight.d.world.engine; if (e.render) e.render(); g.drawImage(cv, 0, 0, W, H); r(g.getImageData(0, 0, W, H).data);
        })));
        const a = await grab(); const head = w.actor.head; w.actor.show = false; const b = await grab(); w.actor.show = true; const c = await grab();
        let body = 0, noise = 0;
        for (let i = 0; i < a.length; i += 4) { const d = (p, q) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 24; if (d(c, b)) body++; if (d(a, c)) noise++; }
        return { body: (100 * body) / (W * H), noise: (100 * noise) / (W * H), head, blank: a.every((v, i) => i % 4 === 3 || v === 0) };
      });
      const bad = res.body < 4 || res.head === false;
      if (!process.env.NOSHOTS) await page.screenshot({ path: path.join(out, `${id}-${String(n).padStart(2, "0")}.png`) });
      row.push(`${bad ? "!" : ""}${res.body.toFixed(0)}${res.head === false ? "h" : ""}${res.noise > 3 ? "~" : ""}${res.blank ? "blank" : ""}`);
      n++;
      if (bad) failed = true;
    }
    console.log(`${id.padEnd(15)} ${row.map((r, i) => (i % 4 ? r : `| ${r}`)).join(" ")}  ${errors.slice(0, 2).join(" ")}`);
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
