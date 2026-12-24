// Dev tool: a film strip of jets' doors and stairs opening, from outside and from the cabin, with how far the stowed stairs reach in
// and how low they swing. Usage: node tools/preview-door.cjs <models-dir (inside the repo's reach)> <out-dir> <folds.json> <ids...>
//   folds.json: { "<id>": { "parts": [...], "ground": -0.95, "hinge": [x, y, z] } }
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
(async () => {
  const [models, out, foldsFile, ...ids] = process.argv.slice(2), F = JSON.parse(fs.readFileSync(foldsFile, "utf8"));
  const server = http.createServer((q, res) => { const u = decodeURIComponent(q.url.split("?")[0]); const f = u.startsWith("/_m/") ? path.join(models, u.slice(4)) : path.join(root, u); fs.readFile(f, (e, d) => (e ? res.writeHead(404).end() : res.writeHead(200, { "content-type": /js$/.test(f) ? "text/javascript" : /html$/.test(f) ? "text/html" : "application/octet-stream" }).end(d))); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`, b = await chromium.launch();
  for (const id of ids) {
    const p = await b.newPage({ viewport: { width: 420, height: 400 } }), { parts, ground, hinge: [x, y, z] } = F[id];
    p.on("pageerror", (e) => console.log("ERR", e.message)); p.on("console", (m) => m.type() === "error" && console.log(m.text().slice(0, 200)));
    await p.goto(base + "/tools/preview-door.html"); await p.waitForFunction(() => document.title === "ready");
    await p.evaluate(([u, q, g]) => window.load(u, q, g), [`/_m/${id}.glb`, parts, ground]);
    const shots = [], k = Math.max(1, (y - ground) / 1.5);
    for (const cam of [[[x + 3.4 * k, y + 0.9 * k, z + 3.4 * k], [x + 0.7 * k, y - 0.15, z]], [[-0.45, y + 1.5, z - 1.5], [x, y + 0.75, z], 70]]) {
      await p.evaluate((c) => window.look(...c), cam);
      for (const t of [0, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) { await p.evaluate((t) => window.setDoor(t), t); shots.push((await p.screenshot()).toString("base64")); }
    }
    const nums = await p.evaluate(() => { let low = 9, at = 0; const s = window.setDoor(0); for (let t = 0; t <= 1.0001; t += 0.02) { const q = window.setDoor(t); if (q.low < low) [low, at] = [q.low, t]; } return { stowed: s, open: window.setDoor(1), lowest: low, lowestAt: +at.toFixed(2) }; });
    console.log(id, JSON.stringify(nums));
    const w = await b.newPage({ viewport: { width: 210 * 7, height: 400 } });
    await w.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(7,210px)">${shots.map((s) => `<img style="display:block;width:210px" src="data:image/png;base64,${s}">`).join("")}</body>`);
    await w.screenshot({ path: path.join(out, `door-${id}.png`) }); await p.close(); await w.close();
  }
  await b.close(); server.close();
})();
