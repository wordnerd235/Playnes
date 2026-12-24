// The photo map's lists of areas (Test3 has a second one): both used, and one that is missing is left out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";

vi.stubGlobal("location", { search: "" });
const { PhotoPatches } = await import("../src/world/photoData.ts");

const area = (name: string, w: number, s: number) => ({
  name, box: [w, s, w + 0.2, s + 0.2], fadeM: 700, tiles: [[15, 100, 101, 200, 201]],
  grid: { west: w, north: s + 0.2, stepLon: 0.1, stepLat: 0.1, width: 3, height: 3 }, bridges: { tileset: `${name}/br/tileset.json`, count: 1 },
});
function serve(lists: Record<string, unknown>) {
  vi.stubGlobal("fetch", async (u: string) => {
    if (u.endsWith("dem.bin.gz")) return new Response(gzipSync(Buffer.from(new Int16Array([5, 0, 0, 5, 0, 0, 5, 0, 0]).buffer)));
    return lists[u] ? new Response(JSON.stringify(lists[u])) : new Response("no", { status: 404 });
  });
}
afterEach(() => vi.unstubAllGlobals());
const A = { attribution: "Photos: X. Buildings: © Y.", patches: { AAA: area("AAA", -82, 36) } };
const B = { attribution: "Photos: X. Far: © Z (2021).", patches: { BBB: area("BBB", -88, 30) } };

describe("photo map lists", () => {
  it("puts the lists together, each area's files from its own place", async () => {
    serve({ "h/patches.json": A, "h/next/patches.json": B });
    const p = await PhotoPatches.loadAll(undefined, ["h/", "h/next/"]);
    expect(p.patches.map((x) => x.code)).toEqual(["AAA", "BBB"]);
    expect(p.tilesetUrls()).toEqual(["h/AAA/br/tileset.json", "h/next/BBB/br/tileset.json"]);
    expect(p.covers(30.1, -87.9)).toBe(true);
    expect(p.height(36.1, -81.9, () => 0)).toBeCloseTo(5);
    expect(p.attribution).toBe("Photos: X. Buildings: © Y. Far: © Z (2021).");
  });
  it("goes on with one list when the other can't be had, and says so when none can", async () => {
    serve({ "h/patches.json": A });
    expect((await PhotoPatches.loadAll(undefined, ["h/", "h/next/"])).patches.length).toBe(1);
    serve({});
    await expect(PhotoPatches.loadAll(undefined, ["h/", "h/next/"])).rejects.toThrow("404");
  });
});
