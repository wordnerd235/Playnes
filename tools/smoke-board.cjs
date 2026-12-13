// Dev tool: flying with friends, steps 2 and 3. Two players in two browsers: Ava (in a Phenom)
// starts a group, Ben joins. Ben sends a quick message; Ben watches Ava's playne; Ben gets out,
// walks to Ava's door, asks for it to open, walks up the steps and sits in a passenger seat;
// Ava sees Ben in her cabin; Ava takes off and Ben rides along; Ava leaves the group and Ben is
// back in his own playne, flying where hers was.
// Usage: node tools/smoke-board.cjs <base-url> <out-dir> [airport]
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

  const A = await player("Ava", "phenom300");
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

  // ---- quick message
  await B.click(".group-hud-btn.say", { force: true });
  check(await until(B, () => document.querySelectorAll(".chat-say").length === 10, null, 20000), "the quick messages open");
  await B.waitForTimeout(1500);
  await B.screenshot({ path: path.join(out, "board-1-say.png") });
  await B.evaluate(() => document.querySelector(".chat-say[data-i='1']").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  check(await until(A, () => [...document.querySelectorAll(".chat-line")].some((l) => l.textContent.includes("Follow me")), null, 20000), "Ava gets Ben's quick message");
  check(await A.evaluate(() => [...window.playnes.flight.friends.shown.values()].some((s) => s.label.text.includes("Follow me"))), "…and it shows over Ben's playne");

  // ---- watch Ava
  check(await B.evaluate((id) => window.playnes.flight.watchFriend(id), aId), "Ben can watch Ava while stopped");
  await B.waitForTimeout(3000);
  const camGap = await B.evaluate((id) => {
    const net = window.playnes.net, st = net.stateOf(net.friends.get(id));
    const c = window.playnes.flight.d.world.widget.scene.camera.positionCartographic;
    return Math.hypot((c.latitude * 180 / Math.PI - st.lat) * 111320, (c.longitude * 180 / Math.PI - st.lon) * 111320 * Math.cos(st.lat * Math.PI / 180));
  }, aId);
  check(camGap < 80, `the camera is behind Ava's playne (${camGap.toFixed(0)} m)`);
  check(await B.isVisible(".watch-banner"), "a Watching banner with Stop");
  await B.screenshot({ path: path.join(out, "board-2-watch.png") });
  await B.click(".watch-stop", { force: true });
  check(await B.evaluate(() => !window.playnes.flight.watching), "Stop ends watching");

  // ---- Ben walks to Ava's door
  await B.evaluate(() => window.playnes.flight.getOut());
  check(await until(B, () => { const w = window.playnes.flight.walker; return w && w.where === "ground"; }, null, 240000), "Ben gets out");
  check(await until(B, (id) => window.playnes.flight.friendPark.has(id), aId, 60000), "Ava's parked playne is known to Ben's walker");
  await B.evaluate((id) => {
    const f = window.playnes.flight, w = f.walker, e = f.friendPark.get(id);
    const pt = f.doorPoint(e.pk, e.ac);
    w.lat = pt.lat; w.lon = pt.lon; w.h = w.ground = w.groundTarget = e.pk.alt;
    w.yaw = w.heading = (e.pk.heading + 90) % 360; w.view = "first";
  }, aId);
  check(await until(B, (id) => window.playnes.flight.guestOf === id && window.playnes.flight.walker.actionLabel() === "Open door", aId, 30000), "at Ava's door: \"Open door\"");
  await B.evaluate(() => window.playnes.flight.walkAction());
  check(await until(A, () => window.playnes.flight.view.doorTarget > 0.5, null, 20000), "Ava's door opens for Ben");
  check(await until(B, () => window.playnes.flight.walker.link.door() > 0.97, null, 240000), "Ben sees the steps down");
  await B.screenshot({ path: path.join(out, "board-3-door.png") });
  await B.keyboard.down("w");
  const inCabin = await until(B, () => window.playnes.flight.walker.where === "cabin", null, 90000);
  await B.keyboard.up("w");
  check(inCabin, "Ben walks up the steps into Ava's cabin");
  // To a passenger seat and sit.
  await B.evaluate(() => {
    const w = window.playnes.flight.walker, c = w.link.cabin;
    const seat = c.seats[2];
    w.local = [seat.stand[0], c.floors[0][4], seat.stand[1]];
  });
  check(await until(B, () => window.playnes.flight.walker.actionLabel() === "Sit", null, 20000), "\"Sit\" by a passenger seat");
  await B.evaluate(() => window.playnes.flight.walkAction());
  check(await until(B, () => window.playnes.flight.walker.where === "seat", null, 120000), "Ben sits down");
  check(await until(A, (id) => { const sh = window.playnes.flight.friends.shown.get(id); return sh && sh.walker && sh.walker.show; }, bId, 30000), "Ava sees Ben in her cabin");
  await A.evaluate(() => { const v = window.playnes.flight.view; v.resetCameraHeading((window.playnes.flight.s.heading + 120) % 360); });
  await A.waitForTimeout(3000);
  await A.screenshot({ path: path.join(out, "board-4-ava-sees-ben.png") });
  // Ava's door shuts once she gets going.
  await A.evaluate(() => { const f = window.playnes.flight; f.s.speed = 3; });
  check(await until(A, () => window.playnes.flight.view.doorTarget < 0.5, null, 20000), "Ava's door shuts when she rolls");

  // ---- Ava takes off; Ben rides along
  await A.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.onGround = false; s.alt += 600; s.speed = 90; s.gearDown = false; s.throttle = 0.7;
    f.d.controls.setThrottle(0.7, false);
  });
  check(await until(B, (id) => { const net = window.playnes.net, st = net.stateOf(net.friends.get(id)); return st && !st.og && st.alt > window.playnes.flight.s.alt + 300; }, aId, 60000), "Ben's game sees Ava in the air");
  await B.waitForTimeout(3000);
  const ride = await B.evaluate((id) => {
    const f = window.playnes.flight, net = window.playnes.net, st = net.stateOf(net.friends.get(id));
    const p = f.walker.position;
    return { d: Math.hypot((p.lat - st.lat) * 111320, (p.lon - st.lon) * 111320 * Math.cos(st.lat * Math.PI / 180)), up: p.height - f.s.alt, where: f.walker.where };
  }, aId);
  check(ride.where === "seat" && ride.d < 15 && ride.up > 300, `Ben rides along in his seat (${ride.d.toFixed(1)} m from Ava's playne, ${ride.up.toFixed(0)} m up)`);
  await B.screenshot({ path: path.join(out, "board-5-riding.png") });

  // ---- Ava leaves: Ben is back in his own playne, flying
  await A.evaluate(() => window.playnes.net.leave());
  check(await until(B, () => !window.playnes.flight.walker && !window.playnes.flight.s.onGround, null, 30000), "Ava leaves: Ben flies his own playne where hers was");
  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
