// Browser check: walking up the Global 8000's steps from a little off their middle (owner, 24 Dec 2026): on at the
// foot, up step by step, never through them. Pictures on the way. Test3 (and the other copies).
// Usage: node tools/smoke-steps.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 620 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  await page.goto(base);
  await page.click(".big-go");
  await page.waitForSelector(".home-grid", { timeout: 60000 });
  await page.evaluate(() => { const g = window.playnes; g.progress.tourDone = true; g.progress.selectedPlane = "global8000"; g.settings.walkStart = true; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight?.walker?.where === "ground", null, { timeout: 90000 });
  // The door open, standing in front of the steps, half a metre to one side, third-person view.
  const st = await page.evaluate(() => {
    const f = window.playnes.flight, w = f.walker, c = w.link.cabin, s = c.stairs, p = w.playne;
    const mid = (s.z[0] + s.z[1]) / 2, x = s.steps.at(-1).x[1] + 1.2, z = mid + 0.45, hr = (p.heading * Math.PI) / 180;
    w.lat = p.lat + (z * Math.cos(hr) + x * Math.sin(hr)) / 111320;
    w.lon = p.lon + (z * Math.sin(hr) - x * Math.cos(hr)) / (111320 * Math.cos((p.lat * Math.PI) / 180));
    w.view = "third";
    w.yaw = w.heading = (p.heading + 90) % 360;
    if (w.link.doorTarget() < 0.5) f.walkAction();
    return { foot: s.steps.at(-1).x[1], sill: s.sill, mid };
  });
  await page.waitForFunction(() => window.playnes.flight.walker.link.door() > 0.98, null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(() => window.playnes.flight.walker.link.door() > 0.98), "the steps are down");
  await page.evaluate(() => {
    const w = window.playnes.flight.walker, was = w.update.bind(w);
    window.trail = [];
    // (In even slices of a sixtieth of a second, or a busy computer's slow frames look like jumps.)
    w.update = (dt, input) => {
      const n = Math.max(1, Math.round(dt * 60));
      for (let i = 0; i < n; i++) {
        was(dt / n, input);
        const inside = w.where === "cabin", q = inside ? { x: w.local[0], z: w.local[2] } : w.toPlayne(w.lat, w.lon);
        window.trail.push([+q.x.toFixed(3), +(inside ? w.local[1] : w.h - w.playne.alt).toFixed(3), +q.z.toFixed(3), inside, dt / n]);
      }
    };
  });
  await page.keyboard.down("w");
  for (let i = 1; i <= 6; i++) {
    const x = st.foot + 0.45 - ((i - 1) * (st.foot + 0.45 - st.sill[0] - 0.1)) / 5;
    await page.waitForFunction((x) => window.trail.at(-1)?.[0] <= x, x, { timeout: 30000 }).catch(() => {});
    await page.screenshot({ path: path.join(out, `steps-${i}.png`) });
  }
  await page.waitForFunction(() => window.playnes.flight.walker.where === "cabin" && window.playnes.flight.walker.local[0] < 0.7, null, { timeout: 30000 }).catch(() => {});
  await page.keyboard.up("w");
  const t = await page.evaluate(() => window.trail);
  const through = t.filter((q) => !q[3] && q[0] < st.foot - 0.05 && q[0] > st.sill[0]).length;
  check(through === 0, `never in among the steps on the ground (${through} frames)`);
  // Up as fast as the steps are steep, no more: a jump is height without the way to go with it.
  let worst = 0;
  for (let i = 1; i < t.length; i++) worst = Math.max(worst, Math.abs(t[i][1] - t[i - 1][1]) - Math.abs(t[i][0] - t[i - 1][0]) * 1.6);
  check(worst < 0.12, `no jump up (${worst.toFixed(3)} m)`);
  check(await page.evaluate(() => { const w = window.playnes.flight.walker; return w.where === "cabin" && w.local[0] < 0.95 && w.local[1] > 2; }), "in the cabin at the top, without letting go of the stick");
  console.log(errors.length ? `${errors.length} page errors:\n${[...new Set(errors)].join("\n")}` : "no page errors");
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
