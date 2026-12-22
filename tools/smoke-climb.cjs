// Dev tool (Test3): friends see each other's movement. Ava parks a Cessna; Ben gets out, opens its
// right door and climbs into the co-pilot's seat, then gets out again; Ava gets out of her own
// seat. Each time the other one's game must draw the body as its owner's game does.
// Usage: node tools/smoke-climb.cjs <base-url> <out-dir> [airport]
const { chromium } = require("playwright");
const path = require("path");

(async () => {
  const [base, out, code = "TRI"] = process.argv.slice(2);
  const relay = process.env.RELAY || "";
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch(!relay && proxy ? { proxy: { server: proxy, bypass: "127.0.0.1,localhost" } } : {});
  let failed = false;
  const check = (ok, msg) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
    if (!ok) failed = true;
  };
  const errors = [];
  const player = async (name, plane) => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 620 }, reducedMotion: "reduce", hasTouch: true });
    await ctx.addInitScript(([relay, name]) => {
      try {
        if (relay) localStorage.setItem("playnes.relay", relay);
        localStorage.setItem("playnes.avatar.v1", JSON.stringify({ name }));
      } catch {}
    }, [relay, name]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(90000); // headless frames can take seconds
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate((plane) => {
      const p = window.playnes.progress;
      p.tourDone = true;
      if (plane) {
        if (!p.planes.includes(plane)) p.planes.push(plane);
        p.selectedPlane = plane;
      }
      localStorage.setItem("playnes.freeSave.v1", "");
      window.playnes.freeSave = null;
    }, plane);
    await page.click(".home-card.free", { force: true });
    await page.waitForSelector(".group-btn", { timeout: 60000 });
    return page;
  };
  const until = (page, fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

  const A = await player("Ava", "c172");
  const B = await player("Ben", null);
  await A.click(".group-btn", { force: true });
  await A.click("[data-a=start]", { force: true });
  check(await until(A, () => window.playnes.net.status === "ready", null, 20000), "Ava starts a group");
  const room = await A.evaluate(() => window.playnes.net.code);
  await A.click("[data-a=done]", { force: true });
  await A.click(`.airport-card:has-text('${code}')`, { force: true });
  await A.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 90000 });
  await B.click(".group-btn", { force: true });
  await B.click("[data-a=type]", { force: true });
  await B.fill(".group-input", room);
  await B.click("[data-a=join]", { force: true });
  check(await until(B, () => window.playnes.flight && window.playnes.flight.phase === "free", null, 120000), "Ben joins and starts at Ava's airport");
  check(await until(B, () => { const f = window.playnes.flight.friends; return f && [...f.shown.values()].some((s) => s.view && s.view.model); }, null, 90000), "Ben sees Ava's playne");
  const aId = await A.evaluate(() => window.playnes.net.me);
  const bId = await B.evaluate(() => window.playnes.net.me);


  const walking = () => { const w = window.playnes.flight.walker; return w && w.where === "ground"; };
  // How far apart the two games draw someone (metres), and how different the pose, over a move.
  const compare = async (mover, seer, id, name, shot) => {
    await seer.evaluate((id) => {
      window.__seen = [];
      const t = setInterval(() => { const st = window.playnes.net.stateOf(window.playnes.net.friends.get(id)), sh = window.playnes.flight.friends.shown.get(id); window.__seen.push({ fg: st && st.fg ? st.fg.slice() : null, drawn: !!(sh && sh.walker && sh.walker.show), seat: st && st.rd ? st.rd.s : -2 }); }, 60);
      window.__stop = () => clearInterval(t);
    }, id);
    await mover.evaluate(() => { window.__did = []; const t = setInterval(() => { const w = window.playnes.flight.walker, b = w && w.body(); if (b) window.__did.push({ in: b.inside, r: b.root.slice(), y: b.yaw, l: b.pose.turns.legL ? b.pose.turns.legL[0] : 0, where: w.where }); }, 30); window.__stop2 = () => clearInterval(t); });
    for (let i = 0; i < 6; i++) { await seer.waitForTimeout(700); if (shot && i % 2) await seer.screenshot({ path: path.join(out, `${shot}-${(i + 1) / 2}.png`) }); }
    await mover.waitForFunction(() => window.playnes.flight.walker === null || window.playnes.flight.walker.where !== "move", null, { timeout: 120000 });
    await seer.waitForTimeout(1500);
    const did = await mover.evaluate(() => (window.__stop2(), window.__did)), seen = await seer.evaluate(() => (window.__stop(), window.__seen));
    const moves = did.filter((d) => d.in), got = seen.filter((q) => q.fg && q.fg[0] === 1);
    const worst = got.length ? Math.max(...got.map((q) => Math.min(...moves.map((d) => Math.hypot(d.r[0] - q.fg[1], d.r[1] - q.fg[2], d.r[2] - q.fg[3]))))) : 99;
    check(got.length > 5 && got.every((q) => q.drawn), `${name}: the other player sees it move by move (${got.length} moments)`);
    check(worst < 0.25, `...in the same places (${(worst * 100).toFixed(0)} cm at most)`);
  };
  // ---- Ben at the right door
  await B.evaluate(() => window.playnes.flight.getOut());
  check(await until(B, walking, null, 240000), "Ben gets out");
  check(await until(B, (id) => window.playnes.flight.friendPark.has(id), aId, 60000), "Ava's parked playne is known");
  await B.evaluate((id) => {
    const f = window.playnes.flight, w = f.walker, e = f.friendPark.get(id), pt = f.doorPoint(e.pk, e.ac, true);
    w.lat = pt.lat; w.lon = pt.lon; w.h = w.ground = w.groundTarget = e.pk.alt; w.yaw = w.heading = (e.pk.heading + 270) % 360;
  }, aId);
  check(await until(B, (id) => window.playnes.flight.guestOf === id && window.playnes.flight.walker.actionLabel() === "Open door", aId, 30000), "at the right door: Open door");
  await B.evaluate(() => window.playnes.flight.walkAction());
  check(await until(A, () => window.playnes.flight.view.guestDoorTarget > 0.5 && window.playnes.flight.view.doorTarget < 0.5, null, 20000), "the right door opens, the pilot's stays shut");
  check(await until(B, () => window.playnes.flight.walker.actionLabel() === "Climb in", null, 120000), "Climb in");
  await A.evaluate(() => { const v = window.playnes.flight.view; v.resetCameraHeading((window.playnes.flight.s.heading + 250) % 360); });
  await A.waitForTimeout(2000);
  await B.evaluate(() => window.playnes.flight.walkAction());
  await compare(B, A, bId, "Ben climbs in", "climb-in");
  check(await until(A, (id) => { const st = window.playnes.net.stateOf(window.playnes.net.friends.get(id)); return st && st.rd && st.rd.s === 1; }, bId, 30000), "Ben sits in the co-pilot's seat");
  await A.screenshot({ path: path.join(out, "climb-seated.png") });
  await B.evaluate(() => window.playnes.flight.walkAction());
  await compare(B, A, bId, "Ben climbs out");
  check(await until(B, walking, null, 60000), "Ben is outside again");
  // ---- Ben jumps, Ava watching
  await A.evaluate((id) => { window.__knee = 0; setInterval(() => { const st = window.playnes.net.stateOf(window.playnes.net.friends.get(id)); if (st && st.w && st.fg) window.__knee = Math.max(window.__knee, st.fg[9 + 2 * 7] || 0, ...st.fg.slice(9)); }, 40); }, bId);
  await B.keyboard.press("Space", { delay: 400 });
  check(await until(A, () => window.__knee > 0.7, null, 30000), "Ava sees Ben's knees bend when he jumps");
  // ---- Ava out of her own seat, Ben watching
  await A.evaluate(() => window.playnes.flight.getOut());
  await A.waitForFunction(() => window.playnes.flight.walker && window.playnes.flight.walker.where === "move", null, { timeout: 240000 });
  await compare(A, B, aId, "Ava climbs out of her own playne", "ava-out");
  check(!errors.length, `no page errors ${errors.slice(0, 3).join(" | ")}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
