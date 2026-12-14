// Dev tool: flying with friends, sharing a playne. Two players in two browsers: Ava (a Phenom,
// crashes off) starts a group, Ben (crashes on) joins, walks up Ava's steps and sits in her
// co-pilot seat. Ava takes off: Ben sees her instruments (and can hide them), looks at the
// playne from outside, asks to fly; Ava lets him: Ben's stick banks Ava's playne, his gear button
// works it, Ava's own buttons wait, and Ben's settings (crashes on) are the playne's. Ava takes
// the controls back; then Ben flies again and gives them back. Ava goes to the menus (Ben's game
// stops drawing her playne) and rejoins next to Ben; Ben goes to the menus, isn't pulled into
// Ava's next flight, and rejoins at the group's airport.
// Usage: node tools/smoke-share.cjs <base-url> <out-dir> [airport]
// RELAY=ws://127.0.0.1:8787 uses a local relay (cd worker && npx wrangler dev).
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
  const player = async (name, plane, crashes) => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 620 }, reducedMotion: "reduce", hasTouch: true });
    await ctx.addInitScript(([relay, name]) => {
      try {
        if (relay) localStorage.setItem("playnes.relay", relay);
        localStorage.setItem("playnes.avatar.v1", JSON.stringify({ name }));
      } catch {}
    }, [relay, name]);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(base);
    await page.click(".big-go", { force: true });
    await page.waitForSelector(".home-grid", { timeout: 60000 });
    await page.evaluate(([plane, crashes]) => {
      const g = window.playnes, p = g.progress;
      p.tourDone = true;
      if (plane) {
        if (!p.planes.includes(plane)) p.planes.push(plane);
        p.selectedPlane = plane;
      }
      g.settings.crashes = crashes;
      localStorage.setItem("playnes.freeSave.v1", "");
      g.freeSave = null;
    }, [plane, crashes]);
    await page.click(".home-card.free", { force: true });
    await page.waitForSelector(".group-btn", { timeout: 10000 });
    return page;
  };
  const until = (page, fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const tap = (page, sel) => page.evaluate((sel) => document.querySelector(sel)?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })), sel);

  const A = await player("Ava", "phenom300", false);
  const B = await player("Ben", null, true);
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

  // ---- Ben walks up Ava's steps to her co-pilot seat
  await B.evaluate(() => window.playnes.flight.getOut());
  check(await until(B, () => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, 240000), "Ben gets out");
  check(await until(B, (id) => window.playnes.flight.friendPark.has(id), aId, 30000), "Ava's parked playne is known to Ben's walker");
  await B.evaluate((id) => {
    const f = window.playnes.flight, w = f.walker, e = f.friendPark.get(id);
    const pt = f.doorPoint(e.pk, e.ac);
    w.lat = pt.lat; w.lon = pt.lon; w.h = w.ground = w.groundTarget = e.pk.alt;
    w.yaw = w.heading = (e.pk.heading + 90) % 360; w.view = "first";
  }, aId);
  check(await until(B, (id) => window.playnes.flight.guestOf === id && window.playnes.flight.walker.actionLabel() === "Open door", aId, 30000), "at Ava's door: \"Open door\"");
  await B.evaluate(() => window.playnes.flight.walkAction());
  check(await until(B, () => window.playnes.flight.walker.link.door() > 0.97, null, 240000), "Ben sees the steps down");
  await B.keyboard.down("w");
  const inCabin = await until(B, () => window.playnes.flight.walker.where === "cabin", null, 90000);
  await B.keyboard.up("w");
  check(inCabin, "Ben walks up the steps into Ava's cabin");
  await B.evaluate(() => {
    const w = window.playnes.flight.walker, c = w.link.cabin;
    const seat = c.seats.find((s) => s.kind === "copilot");
    w.local = [seat.stand[0], 1.09, seat.stand[1]];
  });
  check(await until(B, () => window.playnes.flight.walker.actionLabel() === "Sit", null, 20000), "\"Sit\" by the co-pilot seat");
  await B.evaluate(() => window.playnes.flight.walkAction());
  check(await until(B, () => window.playnes.flight.walker.where === "seat", null, 120000), "Ben sits in the co-pilot seat");
  check(await until(A, () => (document.querySelector(".share-btn span")?.textContent ?? "").includes("Let Ben fly") && !document.querySelector(".share-btn").hidden, null, 30000), "Ava's screen offers \"Let Ben fly\"");

  // ---- Ava takes off; Ben sees her instruments
  await A.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.speed = 3;
  });
  await A.waitForTimeout(1500);
  await A.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.onGround = false; s.alt += 700; s.speed = 90; s.gearDown = false; s.throttle = 0.7; s.bank = 0; s.heading = s.heading;
    f.d.controls.setThrottle(0.7, false);
  });
  check(await until(B, () => { const h = document.querySelector(".hud"); return h && !h.hidden && h.classList.contains("rider"); }, null, 30000), "Ben sees Ava's instruments (no flying controls)");
  const speeds = await B.evaluate(() => document.querySelector(".gauge-speed .gauge-v").textContent);
  check(Number(speeds) > 100, `…with her speed (${speeds} knots)`);
  check(await B.evaluate(() => getComputedStyle(document.querySelector(".hud .yoke")).display === "none"), "…and no yoke");
  await B.waitForTimeout(1500);
  await B.screenshot({ path: path.join(out, "share-1-rider-hud.png") });
  await tap(B, ".walk-btn.hudtoggle");
  check(await until(B, () => document.querySelector(".hud").hidden, null, 10000), "\"Gauges\" hides them");
  await tap(B, ".walk-btn.hudtoggle");
  check(await until(B, () => !document.querySelector(".hud").hidden, null, 10000), "…and shows them again");

  // ---- outside view, looking around
  await B.evaluate(() => window.playnes.flight.walker.toggleView());
  await B.waitForTimeout(1000);
  const orbit = async () => B.evaluate((id) => {
    const net = window.playnes.net, st = net.stateOf(net.friends.get(id));
    const c = window.playnes.flight.d.world.widget.scene.camera.positionCartographic;
    const n = (c.latitude * 180 / Math.PI - st.lat) * 111320, e = (c.longitude * 180 / Math.PI - st.lon) * 111320 * Math.cos(st.lat * Math.PI / 180);
    const brg = ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
    return { d: Math.hypot(n, e), up: c.height - st.alt, behind: ((brg - st.hd + 540) % 360) - 180 };
  }, aId);
  const o1 = await orbit();
  check(o1.d > 12 && o1.d < 60 && o1.up > 0 && Math.abs(Math.abs(o1.behind) - 180) < 30, `View: outside, behind and above Ava's playne (${o1.d.toFixed(0)} m back, ${o1.up.toFixed(0)} m up)`);
  await B.screenshot({ path: path.join(out, "share-2-outside.png") });
  await B.evaluate(() => window.playnes.flight.walker.addLook(90, 0));
  await B.waitForTimeout(800);
  const o2 = await orbit();
  check(Math.abs(Math.abs(o2.behind) - 90) < 30, `dragging goes round it (now ${o2.behind.toFixed(0)}° off the nose)`);
  await B.screenshot({ path: path.join(out, "share-3-outside-side.png") });
  await B.evaluate(() => window.playnes.flight.walker.toggleView());

  // ---- Ben asks to fly; Ava lets him
  check(await until(B, () => !document.querySelector(".walk-btn.fly").hidden, null, 10000), "Ben has \"Ask to fly\"");
  await tap(B, ".walk-btn.fly");
  check(await until(A, () => document.querySelector(".share-btn").classList.contains("pulse"), null, 20000), "Ava's \"Let Ben fly\" button lights up");
  const crashesBefore = await A.evaluate(() => window.playnes.flight.d.crashes);
  await tap(A, ".share-btn");
  check(await until(B, (id) => window.playnes.flight.flyingFor === id, aId, 20000), "Ben has the controls");
  check(await until(A, (id) => window.playnes.flight.copilot && window.playnes.flight.copilot.id === id, bId, 20000), "Ava's game: Ben is flying");
  check(!crashesBefore && (await A.evaluate(() => window.playnes.flight.d.crashes === true)), "Ava's playne now uses Ben's settings (crashes on)");
  check(await B.evaluate(() => !document.querySelector(".hud").classList.contains("rider") && document.querySelector(".walk-pad").hidden), "Ben gets the full flying screen");
  check(await A.evaluate(() => document.querySelector(".hud").classList.contains("rider") && document.querySelector(".share-btn span").textContent === "Take controls"), "Ava's controls go away; \"Take controls\" shows");
  await B.screenshot({ path: path.join(out, "share-4-ben-flies.png") });
  await A.screenshot({ path: path.join(out, "share-5-ava-watches.png") });
  // Ben banks right.
  await B.evaluate(() => window.playnes.controls.setTouchYoke(1, 0, true));
  check(await until(A, () => window.playnes.flight.s.bank > 10, null, 30000), "Ben's stick banks Ava's playne");
  await B.evaluate(() => window.playnes.controls.setTouchYoke(0, 0, false));
  const gearBefore = await A.evaluate(() => window.playnes.flight.s.gearDown);
  await tap(B, "#hud-gear");
  check(await until(A, (g) => window.playnes.flight.s.gearDown !== g, gearBefore, 20000), "Ben's Wheels button works Ava's gear");
  const gearNow = await A.evaluate(() => window.playnes.flight.s.gearDown);
  await A.evaluate(() => window.playnes.controls.emit("gear"));
  await A.waitForTimeout(500);
  check(await A.evaluate((g) => window.playnes.flight.s.gearDown === g, gearNow), "Ava's own buttons wait while Ben flies");

  // ---- While Ben flies, Ava stands up and walks her cabin; then sits back in her seat
  check(await until(A, () => { const b = document.querySelector(".getout-btn"); return b && !b.hidden && b.textContent.includes("Stand up"); }, null, 20000), "Ava can stand up while Ben flies");
  await tap(A, ".getout-btn");
  check(await until(A, () => { const w = window.playnes.flight.walker; return w && w.where === "cabin"; }, null, 60000), "Ava stands up in the cabin");
  check(await A.evaluate(() => !window.playnes.flight.autopilot && !!window.playnes.flight.copilot), "…no autopilot: Ben is still flying");
  await B.evaluate(() => window.playnes.controls.setTouchYoke(-1, 0, true));
  check(await until(A, () => window.playnes.flight.s.bank < -10, null, 30000), "Ben's stick still flies the playne while Ava walks");
  await B.evaluate(() => window.playnes.controls.setTouchYoke(0, 0, false));
  const hudT = await B.evaluate(() => document.querySelector(".gauge-speed .gauge-v").textContent);
  await B.waitForTimeout(3000);
  check(await B.evaluate(() => !document.querySelector(".hud").hidden && !!document.querySelector(".gauge-speed .gauge-v").textContent), `Ben keeps Ava's instruments (${hudT} knots)`);
  await A.evaluate(() => {
    const w = window.playnes.flight.walker, seat = w.link.cabin.seats.find((x) => x.kind === "pilot");
    w.local = [seat.stand[0], w.local[1], seat.stand[1]];
    w.yaw = w.heading = 0;
  });
  await A.waitForTimeout(400);
  check(await A.evaluate(() => window.playnes.flight.walker.actionLabel() === "Fly"), "Ava: \"Fly\" by her seat");
  await A.evaluate(() => window.playnes.flight.walkAction());
  check(await until(A, () => !window.playnes.flight.walker, null, 30000), "Ava sits back down");
  check(await A.evaluate((id) => window.playnes.flight.copilot && window.playnes.flight.copilot.id === id && document.querySelector(".hud").classList.contains("rider"), bId), "…Ben still flying, Ava has \"Take controls\"");

  // ---- Ava takes the controls back
  await tap(A, ".share-btn");
  check(await until(B, () => !window.playnes.flight.flyingFor, null, 20000), "Ava takes the controls back");
  check(await A.evaluate(() => !window.playnes.flight.copilot && window.playnes.flight.d.crashes === false), "…and her own settings (crashes off)");
  check(await until(B, () => document.querySelector(".hud").classList.contains("rider") && !document.querySelector(".walk-pad").hidden, null, 20000), "Ben is back to riding along");

  // ---- Ben flies again and gives them back
  await tap(A, ".share-btn");
  check(await until(B, () => !!window.playnes.flight.flyingFor, null, 20000), "Ava lets Ben fly again");
  check(await until(B, () => (document.querySelector(".share-btn span")?.textContent ?? "") === "Give back" && !document.querySelector(".share-btn").hidden, null, 10000), "Ben sees \"Give back\"");
  await tap(B, ".share-btn");
  check(await until(A, () => !window.playnes.flight.copilot, null, 20000), "Ben gives the controls back");

  // ---- Ava goes to the menus: Ben stops seeing her playne, and is back in his own
  await A.evaluate(() => { const g = window.playnes; g.endFlight(); g.screens.home(); });
  check(await until(B, () => !window.playnes.flight.walker, null, 30000), "Ava leaves the flight: Ben is back in his own playne");
  check(await until(B, (id) => !window.playnes.flight.friends.shown.has(id), aId, 20000), "…and her playne goes from his world");
  check(await until(A, () => [...document.querySelectorAll(".rejoin-btn")].some((b) => b.textContent.includes("Next to Ben")), null, 20000), "Ava's home screen: \"Next to Ben\"");
  check(await A.evaluate(() => [...document.querySelectorAll(".rejoin-btn")].some((b) => b.textContent.includes("Start at"))), "…and \"Start at\" the group's airport");
  await A.screenshot({ path: path.join(out, "share-6-rejoin.png") });
  await A.evaluate(() => [...document.querySelectorAll(".rejoin-btn")].find((b) => b.textContent.includes("Next to Ben")).click());
  check(await until(A, (id) => {
    const f = window.playnes.flight, net = window.playnes.net;
    if (!f || f.phase !== "free" || f.s.onGround) return false;
    const st = net.stateOf(net.friends.get(id));
    return st && Math.hypot((f.s.lat - st.lat) * 111320, (f.s.lon - st.lon) * 111320 * Math.cos(st.lat * Math.PI / 180)) < 2000;
  }, bId, 150000), "Ava rejoins in the air next to Ben");

  // ---- Ben goes to the menus; Ava's next flight doesn't pull him in; he rejoins at the airport
  await B.evaluate(() => { const g = window.playnes; g.endFlight(); g.screens.home(); });
  await A.evaluate(() => window.playnes.net.setWhere(window.playnes.net.groupAirport));
  await B.waitForTimeout(4000);
  check(await B.evaluate(() => !window.playnes.flight), "Ben isn't pulled into a flight again");
  check(await until(B, () => [...document.querySelectorAll(".rejoin-btn")].some((b) => b.textContent.includes("Start at")), null, 20000), "Ben's home screen: \"Start at\" the group's airport");
  await B.evaluate(() => [...document.querySelectorAll(".rejoin-btn")].find((b) => b.textContent.includes("Start at")).click());
  check(await until(B, (c) => window.playnes.flight && window.playnes.flight.phase === "free" && window.playnes.flight.dep.airport.code === c, code, 150000), `Ben starts at ${code} again`);

  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
