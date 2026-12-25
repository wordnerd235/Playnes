// Dev tool: photographs of every jet's cabin in the real game, as you see it standing there (Test3).
// VIEWS: where to stand (metres along the cabin), which way to look (forward, aft, left, right), how far to the left.
// Usage: node tools/shot-cabins.cjs <base-url> <out-dir> <ids...>
const { chromium } = require("playwright");
const { mkdirSync } = require("fs");
const path = require("path");

const VIEWS = {
  latitude: "4.7:a 0.3:f 2.0:a", praetor600: "5.3:a 1.7:a 0.4:f", pc12: "1.0:a -1.4:f", pc24: "4.2:a 0.6:a -0.9:f", hondajet: "2.4:a -0.2:f", phenom100: "2.2:a 0:f", phenom300: "3.7:a -0.1:f",
  challenger3500: "5.8:a 3.2:a 0.8:f", falcon8x: "8.2:a 5.5:a:0.2 2.95:a 6:f", g650er: "9.2:a 6.6:a:0.2 3.9:a:-0.2 1.2:f:-0.3", g700: "12.3:a 9.7:a:0.2 7.0:a:0.2 4.0:a:-0.2 1.2:f:-0.3", global8000: "12.5:a 9.9:a:0.2 7.2:a 4.2:a:-0.2",
};
(async () => {
  const [base, out, ...ids] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  if (!ids.length) ids.push(...Object.keys(VIEWS));
  const browser = await chromium.launch();
  let failed = false;
  for (const id of ids) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 600 }, reducedMotion: "reduce", hasTouch: true });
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
    let n = 0; const row = [];
    for (const q of (VIEWS[id] ?? "").split(" ")) {
      const [z, d, x] = q.split(":");
      await page.evaluate(([z, yaw, x]) => {
        const w = window.playnes.flight.walker, f = w.link.cabin.floors.filter((q) => q[6] !== 2 && z >= q[2] - 0.01 && z <= q[3] + 0.01).sort((a, b) => a[4] - b[4])[0];
        w.view = "first"; w.local = [x, f ? f[4] : w.local[1], z]; w.yaw = w.heading = yaw; w.pitch = -9;
      }, [+z, { f: 0, a: 180, l: 270, r: 90 }[d], +(x ?? 0)]);
      await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, `${id}-${n++}.png`) }); row.push(q);
    }
    console.log(`${id.padEnd(15)} ${row.map((r, i) => (i % 4 ? r : `| ${r}`)).join(" ")}  ${errors.slice(0, 2).join(" ")}`);
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
