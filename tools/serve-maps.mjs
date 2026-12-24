// The map host on this computer, from a folder: the real Worker's code with files in place of R2.
//   node tools/serve-maps.mjs <folder with patches.json> [port] [folder for the older list]
// The first folder is served as areas/; anything else comes from the second one as it is.
import { createServer } from "node:http";
import { existsSync, openSync, readFileSync, readSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";
import { stripTypeScriptTypes } from "node:module";

const [areas, port = "8953", older] = process.argv.slice(2);
const code = stripTypeScriptTypes(readFileSync("maps-host/src/index.ts", "utf8"));
const worker = (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).default;
const AREAS = {
  async get(key, o) {
    const f = join(areas, key.slice("areas/".length));
    if (key.includes("..") || !existsSync(f) || !statSync(f).isFile()) return null;
    const size = statSync(f).size, at = o?.range?.offset ?? 0, n = Math.min(size - at, o?.range?.length ?? size), b = Buffer.alloc(n), fd = openSync(f, "r");
    readSync(fd, b, 0, n, at);
    closeSync(fd);
    return { body: b, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + n) };
  },
};
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname.slice(1));
  if (!path.startsWith("areas/")) {
    const f = older && !path.includes("..") && join(older, path);
    if (!f || !existsSync(f) || !statSync(f).isFile()) return void res.writeHead(404, { "Access-Control-Allow-Origin": "*" }).end();
    return void res.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end(readFileSync(f));
  }
  const r = await worker.fetch(new Request(`http://x${req.url}`, { method: req.method }), { AREAS });
  res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
}).listen(+port, "127.0.0.1", () => console.log(`maps on http://127.0.0.1:${port}/`));
