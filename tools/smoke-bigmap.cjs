// Browser check: the big map never goes blank or blinks while it is moved and zoomed (owner, 26 Dec 2026: "the minimap
// flickers while panning and zooming in/out"). Its pictures come slowly here, as on a phone's network.
// Usage: node tools/smoke-bigmap.cjs <base-url> <out-dir>
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 900, height: 640 }, reducedMotion: "reduce" }); p.setDefaultTimeout(60000);
  // tiles come as slowly as on a phone's network
  await p.route(/world\/tiles\//, async (r) => { await new Promise((q) => setTimeout(q, 250)); await r.continue().catch(() => {}); });
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); await p.goto(process.argv[2]); await p.click(".big-go"); await p.waitForSelector(".home-grid");
  await p.evaluate(() => { const e = (window.playnes.homeWorld ?? window.playnes.world)?.engine; if (e) e._rendering = false; });
  const how = await p.evaluate(() => { const seen = new Set(), q = [window.playnes]; while (q.length) { const o = q.shift(); if (!o || typeof o !== "object" || seen.has(o) || seen.size > 4000) continue; seen.add(o); if (typeof o.openPicker === "function" && typeof o.zoom === "function") { window.__map = o; return "found"; } for (const v of Object.values(o)) if (v && typeof v === "object" && !(v instanceof Node)) q.push(v); } return "none"; });
  console.log(how); await p.evaluate(() => window.__map.open({ pos: { lat: 36.475, lon: -82.407 }, heading: 0, target: null })); await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const g = window.playnes; const map = window.__map; const cv = map.canvas, t = document.createElement("canvas"); t.width = 90; t.height = 60; const c = t.getContext("2d", { willReadFrequently: true });
    let made = 0; const mo = new MutationObserver((l) => { for (const m of l) made += m.addedNodes.length; }); mo.observe(map.layer, { childList: true });
    const frame = () => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)));
    const blue = () => { c.drawImage(cv, 0, 0, 90, 60); const d = c.getImageData(0, 0, 90, 60).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x48) < 3 && Math.abs(d[i + 1] - 0x9c) < 3 && Math.abs(d[i + 2] - 0xde) < 3) n++; return n / 54; };
    const out = {}; const run = async (name, n, step) => { made = 0; const L = []; for (let i = 0; i < n; i++) { step(i); await frame(); L.push(blue()); } await new Promise((q) => setTimeout(q, 1500)); const end = blue(); out[name] = { blankMax: +Math.max(...L).toFixed(1), blankAtEnd: +end.toFixed(1), made }; };
    await run("zoom in", 60, () => map.zoom(1, 1 / 30)); await run("move", 60, () => map.pan(-1, 0, 1 / 30)); await run("zoom out", 55, () => map.zoom(-1, 1 / 30)); await run("move wide", 40, () => map.pan(-0.7, 0, 1 / 30));
    return out; });
  let failed = false, sea = 0; // (plain blue is also the sea in view when a move starts or ends)
  for (const [k, v] of Object.entries(r)) { const ok = v.blankMax <= Math.max(sea, v.blankAtEnd) + 6 && v.made < 80; sea = v.blankAtEnd; failed ||= !ok; console.log(`${ok ? "ok  " : "FAIL"} ${k}: at most ${v.blankMax}% blank (${v.blankAtEnd}% is sea in the end), ${v.made} marks made`); }
  await p.screenshot({ path: require("path").join(process.argv[3], "bigmap.png") }); console.log(errors.length ? errors.join("\n") : "no page errors"); await b.close(); process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.log("FAILED", e.message.slice(0, 300)); process.exit(1); });
