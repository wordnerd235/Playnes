// The page after the device stopped the game (owner's iPhone, 30 Dec 2026): files that don't arrive are asked for again, the page is
// never white, a flight the device stopped is noticed and the map then holds less.   node tools/smoke-restart.cjs <address> [folder for pictures]
const { chromium } = require("playwright");
const BASE = process.argv[2] ?? process.env.BASE ?? "http://127.0.0.1:4173/", SHOT = process.argv[3] ? `${process.argv[3]}/restart.png` : process.env.SHOT;
let bad = 0;
const check = (ok, what) => (console.log(`${ok ? "ok  " : "FAIL"} ${what}`), ok || bad++);
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 874, height: 402 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  await c.addInitScript(() => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 }));
  const p = await c.newPage();
  const look = () => p.evaluate(() => ({ note: !document.getElementById("boot-note").hidden && document.getElementById("boot-note").innerText, turn: getComputedStyle(document.getElementById("rotate-note")).display, back: getComputedStyle(document.documentElement).backgroundColor }));
  // Nothing of the game arrives at first.
  let block = true, pages = 0;
  await c.route(/\/assets\//, (r) => (block ? r.fulfill({ status: 404, body: "gone" }) : r.continue()));
  p.on("request", (r) => r.isNavigationRequest() && pages++);
  await p.goto(BASE);
  await p.waitForFunction(() => !document.getElementById("boot-note").hidden);
  const l = await look();
  check(l.turn === "none" && l.back === "rgb(29, 93, 155)" && /loading the game again/.test(l.note), `without its files: a blue page that says it is loading again (${JSON.stringify(l)})`);
  await p.waitForFunction(() => /didn't load/.test(document.getElementById("boot-note").innerText), null, { timeout: 40000 });
  check(pages === 4, `it asked for the page 3 more times, then stopped with a button (${pages} in all)`);
  if (SHOT) await p.screenshot({ path: SHOT });
  block = false;
  await p.click("#boot-note button");
  await p.waitForSelector(".big-go", { timeout: 60000 });
  check((await look()).note === false && (await p.evaluate(() => sessionStorage.getItem("playnes-boot"))) === null, "the button starts the game, and the message is gone");
  // The files come back by themselves after one failure.
  block = true;
  void p.reload().catch(() => {});
  await p.waitForFunction(() => sessionStorage.getItem("playnes-boot") === "1" && !window.playnes);
  block = false;
  await p.waitForSelector(".big-go", { timeout: 60000 });
  check(true, "one failure: the game comes back without a tap");
  // A flight, and the page stopped in the middle of it.
  await p.evaluate(() => { const g = window.playnes, x = g.progress; x.tourDone = x.heliTourDone = x.tiltTourDone = true; g.settings.walkStart = false; });
  await p.evaluate(() => document.querySelector(".big-go").click());
  await p.waitForSelector(".home-grid", { timeout: 60000 });
  await p.evaluate(() => window.playnes.startMission({ kind: "sandbox", airport: "CLT" }));
  const key = (k) => p.evaluate((q) => localStorage.getItem(q), k), seen = [];
  await p.waitForFunction(() => localStorage.getItem("playnes.flying"), null, { timeout: 90000 });
  // (The flight itself is saved with the next 5-second tick once the pilot has the controls.)
  await p.waitForFunction(() => window.playnes.freeSave, null, { timeout: 60000 });
  const left = await key("playnes.flying");
  check(/tiles|cartoon|basic/.test(left), `a flight leaves its note (${left})`);
  // (Closed the usual way it is taken away.)
  await p.reload();
  await p.waitForSelector(".big-go", { timeout: 60000 });
  check((await key("playnes.t2.glLost")) === null, "closing the page in a flight is not a stop");
  // (Stopped by the device nothing takes the note away: here it is put back as the next page starts.)
  await c.addInitScript((v) => sessionStorage.getItem("once") || (sessionStorage.setItem("once", "1"), Object.keys(localStorage).some((k) => k.startsWith("playnes-test3.")) ? localStorage.setItem("playnes-test3.flying", v) : localStorage.setItem(localStorage.getItem("playnes-test2.seeded") ? "playnes-test2.flying" : localStorage.getItem("playnes-test.seeded") ? "playnes-test.flying" : "playnes.flying", v)), left);
  await p.reload();
  await p.waitForSelector(".big-go", { timeout: 60000 });
  seen.push(await key("playnes.t2.glLost"));
  check(/stopped after/.test(seen[0] ?? "") && (await key("playnes.flying")) === null, `a stopped flight is written down (${seen[0]})`);
  await p.evaluate(() => document.querySelector(".big-go").click());
  await p.waitForSelector(".home-grid", { timeout: 60000 });
  await p.waitForFunction(() => /stopped, but it's saved/.test(document.body.innerText), null, { timeout: 8000 }).then(() => check(true, "and the home screen says the flight is saved"), () => check(false, "and the home screen says the flight is saved"));
  if (SHOT) await p.screenshot({ path: SHOT.replace(".png", "2.png") });
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.log("FAIL", e.message.slice(0, 400)), process.exit(1)));
