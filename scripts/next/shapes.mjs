// Shapes from rows of points, for the playnes measured from drawings (sr71.mjs).
export function shapes({ THREE, V }) {
  const indexed = (pos, idx, nor) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; };
  /** A sheet through rows of points (`wrap`: each row closes on itself). */
  const strip = (rows, wrap = false) => {
    const n = rows[0].length, pos = rows.flat().flatMap((p) => [p.x, p.y, p.z]), idx = [];
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < (wrap ? n : n - 1); j++) { const j1 = (j + 1) % n, a = i * n + j, b = i * n + j1, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
    return indexed(pos, idx);
  };
  /** Every triangle turned to face the way `want(its middle)` points. */
  const orient = (g, want) => {
    const pos = g.attributes.position, idx = g.index.array, a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
      if (b.clone().sub(a).cross(c.clone().sub(a)).dot(want(a.clone().add(b).add(c).multiplyScalar(1 / 3))) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    }
    g.computeVertexNormals(); return g;
  };
  /**
   * Skin: `row(s)` gives the points across at station s, `ss` the stations. The shading is worked out from one
   * station beyond each end too (`pad`), so two skins that meet there show no line. Points on the middle of the
   * playne (x = 0) shade as if the other half were there.
   */
  const skin = (row, ss, want, { pad = [0.05, 0.05], wrap = false } = {}) => {
    const list = [...(pad[0] ? [ss[0] - pad[0]] : []), ...ss, ...(pad[1] ? [ss.at(-1) + pad[1]] : [])], g = orient(strip(list.map(row), wrap), want), n = row(ss[0]).length;
    const P = g.attributes.position, N = g.attributes.normal, from = pad[0] ? n : 0, count = ss.length * n, pos = [], nor = [];
    for (let i = from; i < from + count; i++) { const v = V(N.getX(i), N.getY(i), N.getZ(i)); if (Math.abs(P.getX(i)) < 1e-6) v.x = 0; v.normalize(); pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(v.x, v.y, v.z); }
    const idx = [...g.index.array], out = [];
    for (let i = 0; i < idx.length; i += 3) { const t = [idx[i] - from, idx[i + 1] - from, idx[i + 2] - from]; if (t.every((k) => k >= 0 && k < count)) out.push(...t); }
    return indexed(pos, out, nor);
  };
  /** The same thing on the playne's other side. */
  const mirror = (g) => {
    const h = g.clone();
    for (const k of ["position", "normal"]) { const a = h.attributes[k]; if (a) for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); }
    if (h.index) { const q = h.index.array; for (let i = 0; i < q.length; i += 3) [q[i + 1], q[i + 2]] = [q[i + 2], q[i + 1]]; }
    return h;
  };
  /** A closed shape through rings of points, both ends flat with their own edge, facing outward. */
  const solid = (rows, ends = [true, true]) => {
    const g0 = strip(rows, true), pos = [...g0.attributes.position.array], idx = [...g0.index.array], n = rows[0].length;
    [rows[0], rows.at(-1)].forEach((r, k) => {
      if (!ends[k]) return;
      const c = r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / n), b = pos.length / 3; pos.push(c.x, c.y, c.z); for (const p of r) pos.push(p.x, p.y, p.z);
      for (let j = 0; j < n; j++) { const a = b + 1 + j, d = b + 1 + ((j + 1) % n); k ? idx.push(b, d, a) : idx.push(b, a, d); }
    });
    let vol = 0; const P = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), o = rows[0][0];
    for (let i = 0; i < idx.length; i += 3) vol += P(idx[i]).sub(o).dot(P(idx[i + 1]).sub(o).cross(P(idx[i + 2]).sub(o)));
    if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    const g = indexed(pos, idx); g.computeVertexNormals(); return g;
  };
  /** Points along a curve that leaves `a`, bends toward `m` and arrives at `b` (without `a` itself). */
  const bend = (a, m, b, n) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [0, 1].map((k) => u * u * a[k] + 2 * u * t * m[k] + t * t * b[k]); });
  return { indexed, strip, orient, skin, mirror, solid, bend };
}
