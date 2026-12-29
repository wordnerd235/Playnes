import { appendFileSync, readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Vector3 } from "three";
import { it } from "vitest";
import { looseParts, ScrapCleaner } from "../src/engine/three/scraps.ts";
const say = (...a: unknown[]) => appendFileSync(process.env.LOG!, a.join(" ") + "\n");
it("replay", () => {
  const xyz = new Map<number, Float64Array>(), err = new Map<number, number>(), ix = new Map<string, Uint32Array>(), S: { list: [number, number][] }[] = [];
  const b = (s: string) => { const q = Buffer.from(s, "base64"); return q.buffer.slice(q.byteOffset, q.byteOffset + q.length); };
  for (const l of readFileSync(process.env.F!, "utf8").trim().split("\n")) {
    const d = JSON.parse(l);
    for (const p of d.pieces) if (p.xyz) { xyz.set(p.id, new Float64Array(b(p.xyz))); err.set(p.id, p.err); } else ix.set(`${p.id},${p.v}`, new Uint32Array(b(p.ix)));
    S.push(...d.samples);
  }
  const visibleTiles = new Set<object>(), on: Record<string, (e: unknown) => void> = {}, ids = new Map<Mesh, number>();
  const worker = { postMessage(m: never) { const q = m as { id: number; xyz: Float32Array; index: Uint32Array; up: number[]; scale: number }; (this as never as { onmessage: (e: unknown) => void }).onmessage({ data: { id: q.id, parts: looseParts(Array.from(q.xyz, (v) => v * q.scale), q.index, q.up) } }); }, onmessage: null };
  const c = new ScrapCleaner({ visibleTiles, addEventListener: (n: string, f: never) => void (on[n] = f), forEachLoadedModel() {} } as never, () => worker as never);
  const put = (k: number, v: number) => {
    const p = xyz.get(k)!, o = new Vector3(p[0], p[1], p[2]), f = new Float32Array(p.length);
    for (let i = 0; i < p.length; i++) f[i] = p[i] - o.getComponent(i % 3);
    const g = new BufferGeometry().setAttribute("position", new BufferAttribute(f, 3)).setIndex(new BufferAttribute(ix.get(`${k},${v}`)!.slice(), 1)), m = new Mesh(g), scene = new Group(), tile = { geometricError: err.get(k)! };
    m.applyMatrix4(new Matrix4().makeTranslation(o)); scene.add(m); ids.set(m, k); visibleTiles.add(tile); on["load-model"]({ scene, tile });
  };
  for (const [k, v] of S[+process.env.N!].list) put(k, v);
  const any = c as never as { check(s: object): Generator<void, object[] | null>; suspects: { mesh: Mesh; tris: number[] | null; tries: number }[] };
  say("pieces", ids.size, "suspects", any.suspects.length);
  for (const s of [...any.suspects]) if (process.env.IDS!.split(",").includes(String(ids.get(s.mesh)))) {
    const g = any.check(s); let n = 0, t0 = performance.now(), r = g.next(); while (!r.done) { r = g.next(); n++; }
    say(ids.get(s.mesh), s.tris?.length ?? "whole", "steps", n, (performance.now() - t0).toFixed(1), "ms ->", r.value && r.value.length);
  }
  let first = 0, t = 0, ms = 0; const all = any.suspects.length;
  for (; t < 60000; t += 20) { const a = performance.now(); c.look(t); ms = Math.max(ms, performance.now() - a); if (!first && !any.suspects.some((s) => !s.tries)) { first = t; break; } }
  say("of", all, "every first look done after", first, "ms at 50 fps; gone", c.gone, "slowest", ms.toFixed(1));
});
