// Playnes map host (test): serves single files out of bundles kept in Workers KV.
// A bundle holds one folder of photo tiles (one map column), or one column of building tiles:
// 4-byte little-endian length, a JSON index { name: [offset, length] }, then the files.
// The bundle key rule must match scripts/world/photo_upload.py.

interface Env {
  MAPS: KVNamespace;
}

const TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  glb: "model/gltf-binary",
  json: "application/json",
  gz: "application/octet-stream",
};

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};

export function bundleKey(path: string): [string, string] {
  const slash = path.lastIndexOf("/");
  const dir = slash < 0 ? "" : path.slice(0, slash);
  const name = path.slice(slash + 1);
  if (name.endsWith(".glb") && dir.endsWith("/b")) return [`${dir}/${name.slice(0, name.lastIndexOf("_"))}`, name];
  return [dir, name];
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("no", { status: 405, headers: HEADERS });
    const path = decodeURIComponent(new URL(req.url).pathname.slice(1));
    if (!path || path.includes("..")) return new Response("Playnes maps", { headers: HEADERS });
    const [key, name] = bundleKey(path);
    const buf = await env.MAPS.get(key || "/", { type: "arrayBuffer", cacheTtl: 3600 });
    if (!buf) return new Response("not found", { status: 404, headers: HEADERS });
    const n = new DataView(buf).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, [number, number]>;
    const at = index[name];
    if (!at) return new Response("not found", { status: 404, headers: HEADERS });
    const body = new Uint8Array(buf, 4 + n + at[0], at[1]);
    const ext = name.slice(name.lastIndexOf(".") + 1);
    return new Response(req.method === "HEAD" ? null : body, {
      headers: {
        ...HEADERS,
        "Content-Type": TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": name === "patches.json" ? "public, max-age=300" : "public, max-age=604800",
      },
    });
  },
};
