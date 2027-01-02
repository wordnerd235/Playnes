// Browser check: "Save for offline play", as on the real site: this copy has no recordings of its own (they are in
// ../test/audio/voice). Press the button, take the internet away, open the game again and fly: the map, the
// playne, the sky and the co-pilot's voice are all there.
// Usage: node tools/smoke-offline.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
const http = require("http");
const path = require("path");

(async () => {
  const [base, out] = process.argv.slice(2);
  // The site as GitHub serves it: this copy in a folder, the voices next door. `up` = false: no internet.
  // `blink`: the page itself can't be fetched this many times; `newer`: a newer version is out, this one's files are gone.
  let up = true, blink = 0, newer = false;
  const lost = [];
  const site = http.createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (!up) return lost.push(p), void req.socket.destroy();
    if (p === "/copy/" && blink > 0) return blink--, void req.socket.destroy();
    if (newer && p.startsWith("/copy/assets/")) return void res.writeHead(404).end();
    const to = p.startsWith("/copy/audio/") ? null : p.startsWith("/copy/") ? p.slice(6) : p.startsWith("/test/audio/") ? p.slice(6) : null;
    const r = to === null ? null : await fetch(base + to).catch(() => null);
    if (!r?.ok) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": r.headers.get("content-type") ?? "application/octet-stream" });
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${site.address().port}/copy/`;

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let failed = false;
  const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed = true; };
  const home = async () => {
    await page.click(".big-go");
    await page.waitForSelector(".home-grid");
    await page.evaluate(() => { const p = window.playnes.progress; p.tourDone = p.heliTourDone = true; p.unlockAll = true; });
  };

  // The very first visit, straight to the settings.
  await page.goto(url);
  await home();
  await page.evaluate(() => window.playnes.screens.parentCorner(() => window.playnes.screens.home()));
  const button = page.locator("button", { hasText: "Save for offline play" });
  await button.scrollIntoViewIfNeeded();
  // (Every file waits for a drawn frame, and drawing is slow without a graphics chip: nothing is drawn meanwhile.)
  await page.evaluate(() => { window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => setTimeout(() => window.__raf.call(window, f), 3000); });
  await button.click();
  await page.waitForFunction(() => /All set|Saved \d|Couldn't/.test(document.body.innerText), null, { timeout: 240000 });
  const words = await page.evaluate(() => document.body.innerText.match(/(All set|Saved \d|Couldn't).*/)[0]);
  check(/All set/.test(words), `the button says: ${words}`);
  check(await button.isEnabled(), "the button can be pressed again");
  await page.screenshot({ path: path.join(out, "offline-1-saved.png") });
  const kept = await page.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => /-saved$|^playnes-v/.test(k))), k = await c.keys(); const mb = (await Promise.all(k.map(async (q) => (await (await c.match(q)).blob()).size))).reduce((a, b) => a + b, 0) / 1e6; return { n: k.length, mb: Math.round(mb), voices: k.filter((q) => /test\/audio\/voice\/.*mp3/.test(q.url)).length }; });
  check(kept.voices > 100, `kept: ${kept.n} files, ${kept.mb} MB, ${kept.voices} of them voices`);

  await page.evaluate(() => { window.requestAnimationFrame = window.__raf; });

  // With internet the newest file counts, not the kept one.
  const fresh = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => /-saved$/.test(k));
    if (!name) return null;
    const c = await caches.open(name), u = new URL("./world/world.json", location.href).href, real = await c.match(u);
    await c.put(u, new Response("old"));
    const now = await (await fetch(u, { cache: "no-store" })).text();
    await c.put(u, real);
    return now !== "old";
  });
  check(fresh !== false, "with internet the newest files are used, not the saved ones");

  // No internet: closed and opened again.
  up = false;
  // (Set to Google's map, as a copy with a key is: without internet the game takes the saved one.)
  await context.route(/googleapis\.com/, (r) => r.abort());
  await page.evaluate(() => { const g = window.playnes; g.settings.world = "google"; g.settings.googleKey = "no-internet"; for (const k of Object.keys(localStorage)) if (/settings\.v1$/.test(k)) localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage[k]), world: "google", googleKey: "no-internet" })); });
  await page.goto("about:blank");
  await page.goto(url);
  await home();
  check(true, "opens without internet");
  await page.evaluate(() => { const g = window.playnes; g.progress.selectedPlane = "challenger3500"; g.freeSave = null; g.startMission({ kind: "sandbox", airport: "TRI" }); });
  await page.waitForFunction(() => window.playnes.flight && window.playnes.flight.freeReady);
  await page.waitForTimeout(6000);
  await page.evaluate(() => { const s = window.playnes.flight.s; Object.assign(s, { alt: s.alt + 500, onGround: false, speed: 100, gearDown: false }); });
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => ({ phase: window.playnes.flight.phase, kind: window.playnes.worldKind, voices: Object.keys(window.playnes.audio.manifest).length }));
  check(st.phase === "free" && st.kind === "cartoon", `set to Google's map, it flies without internet (${st.kind})`);
  check(st.voices > 100, `the co-pilot's recordings are found (${st.voices} lines)`);
  await page.screenshot({ path: path.join(out, "offline-2-flying.png") });
  // (Asked for with a kept copy ready is fine: the game always looks for a newer one.)
  const missing = await page.evaluate(async (ps) => { const c = await caches.open((await caches.keys()).find((k) => /-saved$|^playnes-v/.test(k))), out = []; for (const p of new Set(ps)) if (!/sw\.js$/.test(p) && !(await c.match(p))) out.push(p); return out; }, lost);
  const own = missing.filter((p) => p !== "/copy/audio/voice/manifest.json" && p !== "/favicon.ico" && !/\/tiles\//.test(p));
  check(!own.length, `nothing it needed was missing${own.length ? ": " + own.join(" ") : ""}`);
  // The device stopped the game and opens it again, with the connection only just coming back (owner's iPad, 2 Jan 2027: a white page).
  up = true;
  for (const [b, n, what] of [[2, false, "the connection is back after a moment: the newest page"], [9, true, "only the saved, older page can be had: it starts with its own saved files"]]) {
    blink = b, newer = n;
    await page.goto("about:blank");
    await page.goto(url);
    const ok = await page.waitForSelector(".big-go", { timeout: 30000 }).then(() => true, () => false);
    check(ok && (b > 2 || blink === 0), `${what}`);
    if (b > 2 && !ok) await page.screenshot({ path: path.join(out, "offline-3-white.png") });
  }
  console.log(`map tiles asked for outside the saved map: ${missing.filter((p) => /\/tiles\//.test(p)).length}`);
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
  await browser.close();
  site.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
