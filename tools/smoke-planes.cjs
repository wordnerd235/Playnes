// Browser check: playnes flown before are given back (they used to pile up on the graphics chip), one flown again looks right, and
// after a graphics reset the playne and pilot get their pictures back. Cartoon map. node tools/smoke-planes.cjs <url> <out-dir>
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const [url, out = "."] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 640, height: 400 }, reducedMotion: "reduce" });
  const errors = []; let bad = 0;
  p.on("pageerror", (e) => errors.push(e.message)); p.setDefaultTimeout(90000);
  const check = (ok, what) => { if (!ok) bad++; console.log(ok ? "ok  " : "FAIL", what); };
  await p.addInitScript(() => { for (const k of ["playnes-test3", "playnes-test2"]) { localStorage.setItem(k + ".seeded", "1"); localStorage.setItem(k + ".settings.v1", JSON.stringify({ world: "basic" })); } });
  await p.goto(url + "?tier=low"); await p.click(".big-go", { force: true }); await p.waitForSelector(".home-grid");
  const fly = async (plane) => {
    await p.evaluate((plane) => { const g = window.playnes, x = g.progress; g.endFlight(); x.tourDone = x.heliTourDone = true; x.unlockAll = true; x.selectedPlane = plane; g.freeSave = null; g.startMission({ kind: "sandbox", airport: "TRI" }); }, plane);
    await p.waitForFunction((plane) => window.playnes.flight?.ac.id === plane && window.playnes.flight.freeReady && window.playnes.flight.view.model?.show, plane);
    await p.waitForTimeout(2500);
    return p.evaluate(() => { const e = window.playnes.world.engine; return { files: e.files.count, textures: e.renderer.info.memory.textures, shapes: e.renderer.info.memory.geometries }; });
  };
  /** How bright, and how varied, the middle of the picture is (a playne without its pictures is black). */
  const look = async (name) => {
    const f = path.join(out, `planes-${name}.png`); await p.screenshot({ path: f });
    return p.evaluate(async (d) => { const i = new Image(); i.src = "data:image/png;base64," + d; await i.decode(); const c = document.createElement("canvas"); c.width = 640; c.height = 400; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const q = x.getImageData(220, 150, 200, 120).data; let s = 0, dark = 0; for (let k = 0; k < q.length; k += 4) { const v = (q[k] + q[k + 1] + q[k + 2]) / 3; s += v; if (v < 12) dark++; } return { mean: s / (q.length / 4), dark: dark / (q.length / 4) }; }, fs.readFileSync(f).toString("base64"));
  };
  // Things made once, on the first flights: one round before counting. (Test3's map finishes loading in the first flight, not
  // behind the menus: counted from there, that looked like a pile. Five rounds, 28 Dec 2026: level from the second on.)
  for (const id of ["c172", "phenom100", "latitude", "f16"]) await fly(id);
  const first = await fly("c172"), before = await look("1-first");
  const seen = [];
  for (const id of ["phenom100", "latitude", "f16"]) seen.push(await fly(id));
  const last = await fly("c172"), again = await look("2-again");
  check(Math.max(...seen.map((s) => s.files)) <= first.files + 1, `older playnes are given back (files held: ${[first, ...seen, last].map((s) => s.files).join(", ")})`);
  check(last.textures <= first.textures + 14 && last.shapes <= first.shapes + 15, `nothing piles up (pictures ${first.textures} -> ${last.textures}, shapes ${first.shapes} -> ${last.shapes})`);
  check(Math.abs(again.mean - before.mean) < 25 && again.dark < before.dark + 0.05, `a playne flown again looks the same (brightness ${before.mean.toFixed(0)} -> ${again.mean.toFixed(0)})`);
  await p.evaluate(() => { const x = window.playnes.world.engine.renderer.getContext().getExtension("WEBGL_lose_context"); x.loseContext(); setTimeout(() => x.restoreContext(), 1200); });
  await p.waitForTimeout(1500);
  await p.waitForFunction(() => { const e = window.playnes.world.engine; return e.contextLost === 1 && !e.renderer.getContext().isContextLost(); });
  await p.waitForTimeout(9000);
  const after = await look("3-after-reset");
  check(Math.abs(after.mean - again.mean) < 25 && after.dark < again.dark + 0.05, `after a graphics reset the playne has its pictures (brightness ${after.mean.toFixed(0)}, black ${(after.dark * 100).toFixed(1)}%)`);
  const next = await fly("phenom100"); await look("4-next");
  check(next.files <= first.files + 1, "and the next flight starts as usual");
  check(!errors.length, `no page errors ${errors.slice(0, 2).join(" | ")}`);
  await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message.slice(0, 300)); process.exit(1); });
