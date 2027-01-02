// Dev tool: the stunt biplane (Test3 only), as somebody would try it. On foot: start outside clear of the wings, walk at them
// (solid), round to the cockpit, climb in. In the air: full power and the stick held back, a loop and a roll by hand, "Show me", a
// spin let go of, smoke, the map and back, an airshow, a landing, getting out. The game is stepped by hand, so it is quick.
// Usage: node tools/smoke-biplane.cjs <base-url> <out-dir>   (SIZE=phone: a phone's window; VIEW=cockpit: pictures from the seat)
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  if (!process.env.NEXT) return console.log("ok   (the stunt biplane is only in Test3)");
  const browser = await chromium.launch();
  let failed = false;
  const errors = [], check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const open = async (walkStart) => {
    const page = await browser.newPage({ viewport: process.env.SIZE === "phone" ? { width: 844, height: 390 } : { width: 1180, height: 820 }, hasTouch: true, reducedMotion: "reduce" });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "?tier=low");
    await page.click(".big-go");
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((walkStart) => {
      const g = window.playnes;
      Object.assign(g.progress, { tourDone: true, stuntTourDone: true, unlockAll: true, selectedPlane: "s2b" });
      g.settings.walkStart = walkStart;
      g.freeSave = null;
      g.startMission({ kind: "sandbox", airport: "TRI" });
    }, walkStart);
    await page.waitForFunction((w) => { const f = window.playnes.flight; return f && f.phase === "free" && !f.paused && f.view.model && (!w || f.walker); }, walkStart, { timeout: 120000 });
    await page.waitForTimeout(1500);
    // By hand from here: `go(seconds, stick)` flies, or walks.
    await page.evaluate(() => {
      const f = window.playnes.flight, c = window.playnes.controls, U = f.update.bind(f), CU = c.update.bind(c);
      window.held = { roll: 0, pitch: 0, slide: 0 };
      f.update = () => {};
      c.update = (...a) => { const r = CU(...a); Object.assign(c.state, window.held); return r; };
      window.go = (s, stick, until) => {
        Object.assign(window.held, stick);
        let t = 0;
        while (t < s && !(until && until(f))) { U(1 / 30); t += 1 / 30; }
        return t;
      };
      window.__home = { lat: f.s.lat, lon: f.s.lon, alt: f.s.alt, hdg: f.s.heading };
      window.at = () => { const s = f.s, n = f.nose(); return { kt: s.speed / 0.514444, agl: (s.alt - f.groundHeightAt(s)) * 3.28084, pitch: n.pitch, bank: n.bank, hdg: n.heading, ground: s.onGround, phase: f.phase, done: { ...window.playnes.progress.stunts } }; };
      window.walkTo = (x, z, s) => {
        for (let i = 0; i < s * 30; i++) {
          const w = f.walker;
          if (!w || w.where !== "ground") return null;
          const q = w.toPlayne(w.lat, w.lon, w.playne), d = Math.hypot(x - q.x, z - q.z);
          if (d < 0.1) break;
          w.yaw = (w.playne.heading + (Math.atan2(-(x - q.x), z - q.z) * 180) / Math.PI + 360) % 360;
          if (w.camYaw !== null) w.camYaw = w.yaw;
          f.walkPad.stick = { x: 0, y: 1 };
          U(1 / 30);
        }
        f.walkPad.stick = { x: 0, y: 0 };
        window.go(0.3);
        const w = f.walker, q = w && w.toPlayne(w.lat, w.lon, w.playne);
        return q && { x: q.x, z: q.z, where: w.where };
      };
    });
    return page;
  };
  const shot = async (page, n) => { await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, `biplane-${n}.png`) }); };
  const go = (page, s, stick = {}) => page.evaluate(([s, k]) => window.go(s, k), [s, stick]);
  const at = (page) => page.evaluate(() => window.at());

  const foot = async () => {
    const page = await open(true);
    const low = await page.evaluate(() => window.playnes.flight.walker.playne.low);
    await go(page, 0.5);
    const where = () => page.evaluate(() => { const w = window.playnes.flight.walker; return w.toPlayne(w.lat, w.lon, w.playne); });
    const clear = (q) => Math.abs(q.x) > low.half + 0.15 || q.z < low.z0 - 0.15 || q.z > low.z1 + 0.15;
    let q = await where();
    check(!!low && clear(q), `starts outside clear of the wings (${q.x.toFixed(2)} left, ${q.z.toFixed(2)})`);
    await shot(page, "walk-1");
    for (const [name, x, z, tx, tz] of [["behind", 2, -4, 2, 2], ["the front", 2, 2, 2, -3], ["the tip", 5, -0.6, 0, -0.6]]) {
      await page.evaluate(([x, z]) => { const w = window.playnes.flight.walker, p = w.fromPlayne(x, z, w.playne); w.lat = p.lat; w.lon = p.lon; w.vel = { e: 0, n: 0 }; }, [x, z]);
      q = await page.evaluate(([x, z]) => window.walkTo(x, z, 4), [tx, tz]);
      check(q && clear(q), `walking at the wings from ${name}: they are solid (stopped at ${q && `${q.x.toFixed(2)}, ${q.z.toFixed(2)}`})`);
    }
    await page.evaluate(() => { const w = window.playnes.flight.walker, p = w.fromPlayne(3.2, -3.4, w.playne); w.lat = p.lat; w.lon = p.lon; });
    await page.evaluate(() => window.walkTo(1.15, -2.1, 6));
    const act = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent && /climb|get in|hop/i.test(b.textContent)).map((b) => b.textContent.trim()));
    check(act.length > 0, `at the cockpit: a button to climb in (${act.join(", ")})`);
    await shot(page, "walk-2");
    await page.evaluate(() => window.playnes.flight.walkAction());
    for (let i = 0; i < 4; i++) { await go(page, 1.1); await shot(page, `climb-${i + 1}`); }
    check(await page.evaluate(() => window.go(12, {}, (f) => !f.walker) < 12), "climbs in and is at the controls");
    // And out again.
    await page.evaluate(() => { void window.playnes.flight.getOut(); });
    await page.waitForFunction(() => window.playnes.flight.walker); // (the pilot's figure may still be loading on a busy computer)
    await page.waitForTimeout(600);
    for (let i = 0; i < 4; i++) { await go(page, 1.2); await shot(page, `out-${i + 1}`); }
    const more = await page.evaluate(() => window.go(20, {}, (f) => f.walker.where === "ground"));
    await go(page, 1);
    q = await page.evaluate(() => { const w = window.playnes.flight.walker; return w && { ...w.toPlayne(w.lat, w.lon, w.playne), where: w.where }; });
    check(q && q.where === "ground" && clear(q), `gets out again, onto the ground (${more.toFixed(1)} s more, ${q?.where}, ${q && `${q.x.toFixed(2)}, ${q.z.toFixed(2)}`})`);
    await page.close();
  };

  const air = async () => {
    const page = await open(false);
    await shot(page, "1-parked");
    if (process.env.VIEW) await page.evaluate((v) => { window.playnes.flight.view.mode = v; }, process.env.VIEW);
    await page.evaluate(() => window.playnes.controls.setThrottle(1, false));
    // The first thing anyone tries.
    const slow = await page.evaluate(() => { let lo = 999; const off = window.go(30, { pitch: 1 }, (f) => !f.s.onGround); window.go(25, {}, (f) => { lo = Math.min(lo, f.s.speed / 0.514444); return false; }); return { off, lo }; });
    let a = await at(page);
    check(slow.off < 12 && slow.lo > 56 && a.agl > 600 && a.phase === "free", `full power and the stick held right back: off in ${slow.off.toFixed(0)} s, never slower than ${slow.lo.toFixed(0)} kt, ${a.agl.toFixed(0)} ft`);
    await go(page, 45, { pitch: 0.4 });
    await go(page, 14, { pitch: 0 });
    a = await at(page);
    check(Math.abs(a.bank) < 2 && a.kt > 120, `let go: level at ${a.kt.toFixed(0)} kt, ${a.agl.toFixed(0)} ft`);
    await page.dispatchEvent("#hud-smoke", "pointerdown");
    await go(page, 2.3, { pitch: 0.8 });
    await shot(page, "2-loop-up");
    await go(page, 2.6);
    await shot(page, "3-loop-over");
    await go(page, 4);
    await shot(page, "4-loop-down");
    await page.evaluate(() => window.go(8, {}, (f) => f.nose().pitch > -2 && Math.abs(f.nose().bank) < 20));
    await go(page, 6, { pitch: 0 });
    a = await at(page);
    check(a.done.loop === 3, `a loop flown by hand: three stars (${JSON.stringify(a.done)})`);
    await page.evaluate(() => { window.go(1, { roll: 1 }); window.go(4, {}, (f) => Math.abs(f.nose().bank) < 25); });
    await go(page, 4, { roll: 0 });
    a = await at(page);
    check(a.done.roll >= 2 && Math.abs(a.bank) < 5, `and a roll (${JSON.stringify(a.done)})`);
    // The list, and the map: each gives the stick back.
    await page.dispatchEvent("#hud-stunts", "pointerdown");
    await page.waitForSelector("[data-f=spin]");
    await shot(page, "5-list");
    await page.dispatchEvent("[data-f=spin]", "click");
    const spun = await page.evaluate(() => { let most = 0; window.go(70, {}, (f) => { most = Math.max(most, f.s.air?.turns ?? 0); return most > 1.2; }); return most; });
    await shot(page, "6-spin");
    await page.evaluate(() => window.go(25, {}, (f) => !f.stunt.showing));
    a = await at(page);
    check(spun > 1.2 && a.phase === "free" && Math.abs(a.bank) < 15, `"Show me" spins it and hands it back level (bank ${a.bank.toFixed(0)}, ${a.agl.toFixed(0)} ft)`);
    await page.evaluate(() => window.playnes.controls.setThrottle(1, false));
    await go(page, 10);
    const was = (await at(page)).hdg;
    await go(page, 5, { roll: 0.5 });
    a = await at(page);
    check(Math.abs(((a.hdg - was + 540) % 360) - 180) > 20 && Math.abs(a.bank) > 30 && Math.abs(a.bank) < 65, `half stick is an ordinary turn (${a.bank.toFixed(0)}° of bank, ${was.toFixed(0)}° to ${a.hdg.toFixed(0)}°)`);
    await go(page, 4, { roll: 0 });
    // A short airshow.
    await page.dispatchEvent("#hud-stunts", "pointerdown");
    await page.dispatchEvent("[data-a=show]", "click");
    await page.evaluate(() => { window.playnes.flight.stunt.clock; window.go(1); });
    await page.evaluate(() => { window.go(1, { roll: -1 }); window.go(4, {}, (f) => Math.abs(f.nose().bank) < 25); window.go(3, { roll: 0 }); window.playnes.flight.stunt.show.s.left = 0.5; window.go(1); });
    const card = await page.waitForSelector(".pause-card .arrival-icon", { timeout: 8000 }).then(() => page.textContent(".pause-card"), () => "");
    check(/\d+ points/.test(card), `airshow: a card with the points (${card.replace(/\s+/g, " ").slice(0, 60)})`);
    await shot(page, "7-card");
    await page.evaluate(() => [...document.querySelectorAll(".pause-card button")].find((b) => /keep/i.test(b.textContent))?.click());
    // Down again: lined up on the runway it left, power off, a little back at the end, brakes, and the landing card.
    await page.evaluate(() => {
      const f = window.playnes.flight, s = f.s, rw = window.__home, h = (rw.hdg * Math.PI) / 180, back = 900;
      f.setPose({ lat: rw.lat - (back * Math.cos(h)) / 111320, lon: rw.lon - (back * Math.sin(h)) / (111320 * Math.cos((rw.lat * Math.PI) / 180)), alt: rw.alt + 62, heading: rw.hdg, speed: 44 });
      Object.assign(s, { speed: 44, onGround: false, gamma: -4, pitch: -13, bank: 0, vs: -3, aloft: 60 });
      window.playnes.controls.setThrottle(0.1, false);
      window.go(60, {}, () => { window.held.pitch = s.onGround ? 0 : s.alt - rw.alt < 7 ? 0.35 : 0; window.held.brake = s.onGround ? 0.7 : 0; window.playnes.controls.setThrottle(s.onGround || s.alt - rw.alt < 20 ? 0 : 0.1, false); return s.onGround && s.speed < 0.3; });
      window.go(3);
    });
    a = await at(page);
    check(a.ground && a.phase !== "crashed" && a.kt < 1, `lands and stops (${a.phase})`);
    await shot(page, "8-landed");
    check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(" | ")}`);
    await page.close();
  };
  const job = process.env.PART === "foot" ? [foot] : process.env.PART === "air" ? [air] : [foot, air];
  await Promise.all(job.map((j) => j().catch((e) => check(false, e.message.slice(0, 400)))));
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
