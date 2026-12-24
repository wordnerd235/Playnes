// Playnes map host (test): serves single files out of bundles kept in Workers KV.
// A bundle holds one folder of photo tiles (one map column), or one column of building tiles:
// 4-byte little-endian length, a JSON index { name: [offset, length] }, then the files.
// The bundle key rule must match scripts/world/photo_upload.py.

// Areas in pieces (scripts/world/photo_split.py) are in the private R2 bucket under areas/, one object a file, but
// their photos from zoom 11 down are in one pack per zoom 11 square, read a part at a time.

interface Env {
  MAPS: KVNamespace;
  AREAS: R2Bucket;
}

const TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  glb: "model/gltf-binary",
  json: "application/json",
  gz: "application/octet-stream",
};

const typeOf = (name: string) => TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "application/octet-stream";
const agesOf = (name: string) => (name.endsWith("patches.json") ? "public, max-age=300" : "public, max-age=604800");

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

/** areas/MOB1/img/16/16713/26880.webp: which pack, and the name in it (null: a file of its own). */
export function packOf(path: string): [string, string] | null {
  const m = /^(areas\/[^/]+\/img)\/(\d+)\/(\d+)\/(\d+)\.webp$/.exec(path);
  if (!m || +m[2] < 11) return null;
  const f = 2 ** (+m[2] - 11);
  return [`${m[1]}/${Math.floor(+m[3] / f)}_${Math.floor(+m[4] / f)}.pack`, `${m[2]}/${m[3]}/${m[4]}`];
}

/** A pack's index: where its files start, and each one's place. Kept while this copy of the Worker lives. */
type Index = { start: number; at: Record<string, [number, number]> };
const indexes = new Map<string, Index | null>();
const HEAD = 65536;

async function packIndex(bucket: R2Bucket, key: string): Promise<Index | null> {
  const had = indexes.get(key);
  if (had !== undefined) return had;
  let got = await bucket.get(key, { range: { offset: 0, length: HEAD } });
  let out: Index | null = null;
  if (got) {
    let buf = await got.arrayBuffer();
    const n = new DataView(buf).getUint32(0, true);
    if (4 + n > buf.byteLength) {
      got = await bucket.get(key, { range: { offset: 0, length: 4 + n } });
      if (!got) return null;
      buf = await got.arrayBuffer();
    }
    out = { start: 4 + n, at: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) };
  }
  if (indexes.size > 60) indexes.delete(indexes.keys().next().value!);
  indexes.set(key, out);
  return out;
}

async function fromAreas(bucket: R2Bucket, path: string): Promise<ArrayBuffer | ReadableStream | null> {
  const pack = packOf(path);
  if (!pack) return (await bucket.get(path))?.body ?? null;
  const index = await packIndex(bucket, pack[0]), at = index?.at[pack[1]];
  if (!index || !at) return null;
  return (await bucket.get(pack[0], { range: { offset: index.start + at[0], length: at[1] } }))?.body ?? null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("no", { status: 405, headers: HEADERS });
    const path = decodeURIComponent(new URL(req.url).pathname.slice(1));
    if (!path || path.includes("..")) return new Response("Playnes maps", { headers: HEADERS });
    if (path.startsWith("areas/")) {
      const body = path.endsWith(".pack") ? null : await fromAreas(env.AREAS, path);
      if (!body) return new Response("not found", { status: 404, headers: HEADERS });
      return new Response(req.method === "HEAD" ? null : body, { headers: { ...HEADERS, "Content-Type": typeOf(path), "Cache-Control": agesOf(path) } });
    }
    const [key, name] = bundleKey(path);
    const buf = await env.MAPS.get(key || "/", { type: "arrayBuffer", cacheTtl: 3600 });
    if (!buf) return new Response("not found", { status: 404, headers: HEADERS });
    const n = new DataView(buf).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, [number, number]>;
    const at = index[name];
    if (!at) return new Response("not found", { status: 404, headers: HEADERS });
    const body = new Uint8Array(buf, 4 + n + at[0], at[1]);
    return new Response(req.method === "HEAD" ? null : body, {
      headers: {
        ...HEADERS,
        "Content-Type": typeOf(name),
        "Cache-Control": agesOf(name),
      },
    });
  },
};
