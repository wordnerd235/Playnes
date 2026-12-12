// Dev tool: flying with friends. Two players in two separate browsers: A starts a group, B types
// the code and joins, B starts at A's airport, each sees the other's playne; A flies off and B
// sees it move; "Fly to" puts B beside A; B leaves and A's world loses B's playne.
// Usage: node tools/smoke-multi.cjs <base-url> <out-dir> [airport]
// RELAY=ws://127.0.0.1:8787 uses a local relay (cd worker && npx wrangler dev); otherwise the
// real one (in the cloud environment it goes through the network proxy).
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
  const player = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 620 }, reducedMotion: "reduce" });
    // FORCE_RELAY=1: Ben's browser has no WebRTC, so everything goes through the relay.
    if (process.env.FORCE_RELAY && name === "Ben") await ctx.addInitScript(() => { delete window.RTCPeerConnection; });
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
    await page.evaluate(() => {
      window.playnes.progress.tourDone = true;
      localStorage.setItem("playnes.freeSave.v1", "");
      window.playnes.freeSave = null;
    });
    await page.click(".home-card.free", { force: true });
    await page.waitForSelector(".group-btn", { timeout: 10000 });
    return page;
  };
  const until = (page, fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

  const A = await player("Ava");
  const B = await player("Ben");

  // A starts a group.
  await A.click(".group-btn", { force: true });
  await A.click("[data-a=start]", { force: true });
  check(await until(A, () => window.playnes.net.status === "ready", null, 20000), "A starts a group");
  const room = await A.evaluate(() => window.playnes.net.code);
  check(/^[A-Z]+-[A-Z]+-\d\d$/.test(room || ""), `A gets a code (${room})`);
  await A.screenshot({ path: path.join(out, "multi-1-code.png") });
  await A.click("[data-a=done]", { force: true });
  // A picks an airport and starts.
  await A.click(`.airport-card:has-text('${code}')`, { force: true });
  await A.waitForFunction(() => window.playnes.flight && window.playnes.flight.phase === "free", null, { timeout: 90000 });

  // B joins with the code typed in lower case with spaces.
  await B.click(".group-btn", { force: true });
  await B.click("[data-a=type]", { force: true });
  await B.fill(".group-input", room.toLowerCase().replace(/-/g, " "));
  await B.click("[data-a=join]", { force: true });
  check(await until(B, () => window.playnes.net.status === "ready", null, 20000), "B joins with the code");
  check(await until(B, () => window.playnes.flight && window.playnes.flight.phase === "free", null, 120000), "B starts where A is flying from");
  const bAp = await B.evaluate(() => window.playnes.flight.landedAt);
  check(bAp === code, `B's airport is ${bAp}`);
  check(await until(A, () => [...window.playnes.net.friends.values()].some((f) => f.name === "Ben" && f.snaps.length > 0), null, 60000), "A hears from Ben");
  check(await until(B, () => [...window.playnes.net.friends.values()].some((f) => f.name === "Ava" && f.snaps.length > 0), null, 60000), "B hears from Ava");
  const direct = await B.evaluate(() => [...window.playnes.net.friends.values()].map((f) => f.direct));
  console.log("info direct connection:", JSON.stringify(direct));
  check(await until(A, () => { const f = window.playnes.flight.friends; return f && [...f.shown.values()].some((s) => s.view && s.view.model); }, null, 60000), "A sees Ben's playne");
  const gap = await B.evaluate(() => {
    const f = [...window.playnes.net.friends.values()][0], s = window.playnes.net.stateOf(f), me = window.playnes.flight.s;
    return Math.hypot((s.lat - me.lat) * 111320, (s.lon - me.lon) * 111320 * Math.cos((me.lat * Math.PI) / 180));
  });
  check(gap > 50 && gap < 400, `B lines up further along the runway from A (${gap.toFixed(0)} m apart)`);
  // B looks back at A's playne.
  await B.evaluate(() => { const v = window.playnes.flight.view; v.resetCameraHeading && v.resetCameraHeading((window.playnes.flight.s.heading + 180) % 360); });
  await B.waitForTimeout(3000);
  await B.screenshot({ path: path.join(out, "multi-2-b-sees-a.png") });

  // A flies: up and away. B sees A move.
  await A.evaluate(() => {
    const f = window.playnes.flight, s = f.s;
    s.onGround = false; s.alt += 600; s.speed = 70; s.gearDown = false; s.throttle = 0.7;
    f.d.controls.setThrottle(0.7, false);
  });
  const pos0 = await B.evaluate(() => { const f = [...window.playnes.net.friends.values()][0]; const s = window.playnes.net.stateOf(f); return { lat: s.lat, lon: s.lon, alt: s.alt }; });
  // (Headless drawing is slow, a frame or two a second: wait until it shows.)
  await until(B, (p0) => { const f = [...window.playnes.net.friends.values()][0]; const s = f && window.playnes.net.stateOf(f); return s && s.alt - p0.alt > 300; }, pos0, 60000);
  await B.waitForTimeout(3000);
  const pos1 = await B.evaluate(() => { const f = [...window.playnes.net.friends.values()][0]; const s = window.playnes.net.stateOf(f); return { lat: s.lat, lon: s.lon, alt: s.alt, og: s.og }; });
  const moved = Math.hypot((pos1.lat - pos0.lat) * 111320, (pos1.lon - pos0.lon) * 111320 * Math.cos((pos0.lat * Math.PI) / 180));
  check(moved > 30 && !pos1.og, `B sees A flying (moved ${moved.toFixed(0)} m, ${(pos1.alt - pos0.alt).toFixed(0)} m up)`);
  // Minimap dot.
  check(await B.evaluate(() => (window.playnes.flight.friends.positions() || []).length === 1), "A is on B's map");

  // B: Fly to A (from the group panel).
  await B.click(".group-hud-btn", { force: true });
  await B.waitForSelector("[data-a=fly]", { timeout: 30000 });
  await B.screenshot({ path: path.join(out, "multi-3-panel.png") });
  await B.evaluate(() => document.querySelector("[data-a=fly]").click());
  await B.waitForTimeout(2500);
  const near = await B.evaluate(() => {
    const f = [...window.playnes.net.friends.values()][0], s = window.playnes.net.stateOf(f), me = window.playnes.flight.s;
    return { d: Math.hypot((s.lat - me.lat) * 111320, (s.lon - me.lon) * 111320 * Math.cos((me.lat * Math.PI) / 180)), air: !me.onGround };
  });
  check(near.air && near.d < 600, `"Fly to" puts B beside A in the air (${near.d.toFixed(0)} m)`);
  await B.evaluate(() => window.playnes.flight.view.resetCameraHeading(window.playnes.flight.s.heading));
  await B.waitForTimeout(3000);
  await B.screenshot({ path: path.join(out, "multi-4-formation.png") });

  // B leaves: A's world forgets B.
  await B.evaluate(() => window.playnes.net.leave());
  check(await until(A, () => window.playnes.net.friends.size === 0 && [...window.playnes.flight.friends.shown.values()].length === 0, null, 30000), "B leaves: B's playne disappears for A");
  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
