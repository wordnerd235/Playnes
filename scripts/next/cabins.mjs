// Test3: every jet's own cabin (owner, 25 Dec 2026: "match unique offerings specific to the jet models ... as
// fancy and impressive as pictures can show them"). CABINS says what each has and where, after the makers'
// own cabin photos, brochures and floor plans (docs/HANDOFF.md lists them); buildCabin() makes the furniture and
// tells jet-kit where there is room to walk and sit; cabin_look.py paints each one's materials.
//
// z: forward along the playne (metres), side: 1 left, -1 right.
//   rows, tables   single seats a side (sides: only there)          sofas   [z0, z1, side]
//   dining         two seats abreast, two and two at one table      beds    made up, head end aft
//   credenzas      low cabinets: { z0, z1, side, screen, flowers }  closets tall cabinets  [z0, z1, side]
//   walls          bulkheads with an opening: { z, screen: side }   cases   luggage at the back
const COPPER = "#c98a63", GOLD = "#c9a45c", SILVER = "#c3c7cc";
export const CABINS = {
  latitude: {
    // Textron's Latitude photos and floor plan: burl ledges with copper, charcoal lower walls, veined carpet; a two-place
    // side-facing couch by the galley, four in a club, two more facing forward.
    rows: [{ z: 2.5, facing: "aft" }, { z: 1.32 }, { z: 0.16 }], tables: [1.92], sofas: [[3.02, 4.2, -1]], sofaDepth: 0.66, credenzas: [{ z0: 3.1, z1: 4.1, side: 1, depth: 0.27, flowers: true }], windowSeat: 2.33,
    pal: { leather: "#ddd1bd", trim: "#c4b49c", wood: "#6d3f25", carpet: "#b7a698", wall: "#efe8dc", dado: "#3d3936", pillow: "#8c4a34" },
    look: { seat: "bars", stitch: "#a8977c", carpet: "marble", c2: "#6a574c", wood: "burl", side: "sculpt", side2: "#57504a", accent: COPPER, stone: "cream", entry: "stone", vents: 3, ledge: "wood" },
  },
  praetor600: {
    rows: [{ z: 4.88, facing: "aft" }, { z: 3.62 }, { z: 2.5, facing: "aft", sides: [1] }, { z: 1.28, sides: [1] }], tables: [4.25, 1.89], sofas: [[0.95, 2.9, -1]], walls: [{ z: 5.52 }, { z: 0.02, screen: -1 }], windowSeat: 3.53,
    pal: { leather: "#d6cdbd", trim: "#bcb09c", wood: "#a48e74", carpet: "#d5cbba", wall: "#f4f1ea", dado: "#cfc6b6", pillow: "#6d6f43" },
    look: { seat: "wave", stitch: "#a59a85", carpet: "swirl", c2: "#a2927c", wood: "oak", side: "sweep", side2: "#a48e74", accent: GOLD, stone: "white", entry: "wood", ceiling: "tech", glow: "#58e0d4", base: "taper", ledge: "cream" },
  },
  pc12: {
    walls: [], cases: true, // (rows and tables: pc12Front, by its doors and windows)
    pal: { leather: "#cfd0d0", trim: "#202124", wood: "#26231f", carpet: "#202124", wall: "#f3f2ee", dado: "#2b2c2f", pillow: "#df6a28" },
    look: { seat: "vee", stitch: "#8d9092", carpet: "shard", c2: "#e2702a", c3: "#d9dad8", wood: "ebony", side: "panel", side2: "#3a3b3f", accent: SILVER, stone: "black", entry: "carpet", ledge: "black" },
  },
  pc24: {
    rows: [{ z: 3.4, facing: "aft" }, { z: 2.2 }, { z: 1.05, sides: [1] }, { z: -0.1, sides: [1] }], tables: [2.8], sofas: [[-0.6, 1.4, -1]], sofaDepth: 0.64, cases: true,
    pal: { leather: "#efebe4", trim: "#d8d1c6", wood: "#241d19", carpet: "#1e2a44", wall: "#f4f1eb", dado: "#2a2522", pillow: "#1f3358" },
    look: { seat: "diamond", stitch: "#b9b0a2", carpet: "bamboo", c2: "#c8b48c", wood: "ebony", side: "panel", side2: "#3a322d", accent: SILVER, stone: "white", entry: "stone", glass: true, cloth: "#e3d8c6", ledge: "black", legrest: true },
  },
  hondajet: {
    // The "Steel" theme of the Elite II brochure: ribbed two-tone seats, black marble arcs, slim lights between the windows.
    pal: { leather: "#cbccca", trim: "#8d9194", wood: "#6f6e6c", carpet: "#47494c", wall: "#ecebe6", dado: "#c4c5c2", pillow: "#33435e" },
    look: { seat: "ribs", stitch: "#6f7375", carpet: "fleck", c2: "#5d6064", wood: "ash", side: "arcs", side2: "#1b2028", accent: SILVER, stone: "nero", entry: "wood", slits: true, ledge: "grey", tableStone: true },
  },
  phenom100: {
    // 100EX brochure: pale leather, navy storage bins between the seats, gold-rimmed black cup holders, black ceiling panels.
    rows: [{ z: 1.57, facing: "aft" }, { z: 0.41 }], // (the front pair 3 cm back: the door's post passes right behind)
    pal: { leather: "#dadbdb", trim: "#b9bcc0", wood: "#5b5f68", carpet: "#7c7f82", wall: "#f3f2ef", dado: "#dcdcd9", pillow: "#2d3a5a" },
    look: { seat: "plain", stitch: "#a3a6a9", carpet: "fleck", c2: "#5f6265", wood: "ash", side: "bin", side2: "#2d3a5a", accent: GOLD, stone: "white", entry: "carpet", ceiling: "wings", glow: "#ffffff", ledge: "pale" },
  },
  phenom300: {
    // 300E brochure: navy leather, charcoal diamond quilting, orange piping, dark gloss wood, the lit panel along the ceiling.
    pal: { leather: "#212e4c", trim: "#1a2440", wood: "#42221a", carpet: "#7a746b", wall: "#f0f0ee", dado: "#d3d2ce", pillow: "#c9672f" },
    look: { seat: "diamond", insert: "#444a52", stitch: "#c2c7cc", piping: "#d2743a", carpet: "chevron", c2: "#5c574f", wood: "mahogany", side: "panel", side2: "#42221a", accent: SILVER, stone: "grey", entry: "stone", ceiling: "tech", glow: "#5a8cff", ledge: "wood" },
  },
  challenger3500: {
    rows: [{ z: 5.42, facing: "aft" }, { z: 4.24 }, { z: 2.98, facing: "aft", sides: [1] }, { z: 1.76, sides: [1] }], tables: [4.83, 2.37], sofas: [[1.3, 3.35, -1]], walls: [{ z: 5.97 }, { z: 0.45, screen: -1 }], windowSeat: 4.36,
    pal: { leather: "#d8d0c3", trim: "#4b4643", wood: "#54382a", carpet: "#6f6c6b", wall: "#f1ede6", dado: "#b9b0a4", pillow: "#9b1c24" },
    look: { seat: "nuage", stitch: "#9c9284", carpet: "ripple", c2: "#8b8786", wood: "walnut", side: "panel", side2: "#54382a", accent: SILVER, stone: "grey", entry: "stone", base: "float", ledge: "black" },
  },
  falcon8x: {
    // Dassault's 8X photos: ivory leather, dark gloss wood, a triangle-woven aubergine carpet; three lounges: a club of four,
    // a table for four facing a long low cabinet, and two sofas facing each other with olive throws.
    rows: [{ z: 7.72, facing: "aft" }, { z: 6.5 }], tables: [7.11], dining: [{ side: -1, fore: 5.1, aft: 3.82 }], credenzas: [{ z0: 3.45, z1: 5.5, side: 1, books: true }], sofas: [[0.62, 2.82, 1], [0.62, 2.82, -1]],
    walls: [{ z: 8.32 }, { z: 5.78 }, { z: 3.14, screen: -1 }, { z: 0.26, screen: 1 }], vanity: [-0.75, 0.1, -1], windowSeat: 6.22,
    pal: { leather: "#e6e1d7", trim: "#d2cabd", wood: "#4c2417", carpet: "#503a40", wall: "#f3f0ea", dado: "#cfc6ba", pillow: "#26282b" },
    look: { seat: "yoke", stitch: "#b8afa0", carpet: "triangles", c2: "#644b51", wood: "macassar", side: "panel", side2: "#4c2417", accent: SILVER, stone: "nero", entry: "stone", cloth: "#cfcdc9", throw: "#6e6a1e", ledge: "wood", legrest: true },
  },
  g650er: {
    // Qatar Executive's G650ER photos: taupe leather with leaf quilting, almost black wood, cream cloth walls, a made-up bed.
    rows: [{ z: 8.72, facing: "aft" }, { z: 7.52 }, { z: 3.3, facing: "aft", sides: [-1] }, { z: 2.1, sides: [-1] }], tables: [8.12, 2.7], dining: [{ side: -1, fore: 6.08, aft: 4.8 }], credenzas: [{ z0: 4.55, z1: 6.35, side: 1, screen: true, flowers: true }],
    beds: [[1.15, 3.2, 1]], walls: [{ z: 9.36 }, { z: 6.78 }, { z: 4.12, screen: -1 }, { z: 0.42 }], closets: [[9.45, 10.02, 1]], vanity: [-0.8, 0.2, -1], windowSeat: 7.82,
    pal: { leather: "#8f7359", trim: "#5b4636", wood: "#33231c", carpet: "#5b4838", wall: "#e9e0d1", dado: "#4a392d", pillow: "#6b1f2a" },
    look: { seat: "leaf", stitch: "#6b533e", carpet: "swirl", c2: "#7b644f", wood: "wenge", side: "panel", side2: "#33231c", accent: GOLD, stone: "brown", entry: "stone", throw: "#b9b2a8", arm: "wide", ledge: "wood", legrest: true, strap: true },
  },
  g700: {
    // Qatar Executive's G700 photos: tan leather with chevron quilting, ink-and-sand carpet, a dark patterned sofa, yellow
    // cushions; club, table for four, lounge and a bedroom at the back (Gulfstream: up to five living areas).
    rows: [{ z: 11.85, facing: "aft" }, { z: 10.65 }, { z: 6.4, facing: "aft", sides: [1] }, { z: 5.2, sides: [1] }, { z: 3.35, facing: "aft", sides: [-1] }, { z: 2.15, sides: [-1] }], tables: [11.25, 5.8, 2.75], dining: [{ side: -1, fore: 9.22, aft: 7.92 }],
    credenzas: [{ z0: 7.7, z1: 9.5, side: 1, screen: true, flowers: true }], sofas: [[4.75, 6.8, -1]], beds: [[1.2, 3.25, 1]], walls: [{ z: 12.46 }, { z: 9.92 }, { z: 7.26 }, { z: 4.2, screen: -1 }, { z: 0.45 }], closets: [[12.55, 13.1, 1]], vanity: [-0.8, 0.22, -1], windowSeat: 10.5,
    pal: { leather: "#b8946f", trim: "#9a7856", wood: "#54443a", carpet: "#bb9d7c", wall: "#ebe0d0", dado: "#8f7358", pillow: "#e2a91d" },
    look: { seat: "chevron", stitch: "#8d6c4c", carpet: "marble", c2: "#29334a", wood: "wenge", side: "panel", side2: "#54443a", accent: GOLD, stone: "brown", entry: "stone", cloth: "#4b3a30", weave: true, throw: "#e2a91d", arm: "wide", ledge: "wood", legrest: true, strap: true },
  },
  global8000: {
    // Bombardier's four suites: club, conference, entertainment (a three-place divan facing the big screen) and the principal suite.
    rows: [{ z: 12.05, facing: "aft" }, { z: 10.85 }, { z: 3.6, facing: "aft", sides: [-1] }], tables: [11.45], dining: [{ side: -1, fore: 9.4, aft: 8.1 }], credenzas: [{ z0: 7.85, z1: 9.65, side: 1, books: true, flowers: true }, { z0: 4.95, z1: 7.0, side: -1, screen: true, big: true }],
    sofas: [[4.9, 7.0, 1]], beds: [[1.35, 3.6, 1]], walls: [{ z: 12.72, screen: -1 }, { z: 10.1 }, { z: 7.44 }, { z: 4.36 }, { z: 0.62 }], closets: [[0.78, 1.28, 1], [12.85, 13.6, 1]], vanity: [-1.3, 0.35, -1], windowSeat: 11.05,
    pal: { leather: "#c9b193", trim: "#3c3633", wood: "#30201a", carpet: "#8d857b", wall: "#f2ede4", dado: "#5a514a", pillow: "#a8102a" },
    look: { seat: "nuage", stitch: "#94806a", carpet: "ripple", c2: "#aaa298", wood: "ebony", side: "panel", side2: "#30201a", accent: COPPER, stone: "cream", entry: "stone", base: "float", cloth: "#d8cfc1", throw: "#7c746b", ledge: "wood", legrest: true },
  },
};

export function buildCabin(K) {
  const { THREE, V, C, T, id, S, MAT, XMAT, INSIDE, IN, inPlace, part, add, inPut, soft, at, box, rail, faceOn, plainIn, cylinderBetween, halfW, LIN, LEDGE, AISLE, HEADY, TOP, D, CK, PZ, CX, floorEnd, aisleHalf, WELLX, repeat, clamp, lerp } = K;
  const CB = S.cabin, LK = CB.look, WHITE = C("#ffffff"), SW = CB.seatWidth ?? 0.46, cabinMid = (CK.bulkheadZ + floorEnd) / 2;
  const plain = (geo, name, m, o = {}) => inPut(geo, o.tint ? C(o.tint) : WHITE, plainIn(name), m, o);
  /** The -z face of a block w x h shows a place (a seat's back shell), the rest a plain spot. */
  const rearOn = (place, w, h, other) => { const o = plainIn(other)(); return (q, c, n) => (n.z < -0.55 ? q.map((p) => inPlace(IN, IN[place], 0.5 - p.x / w, 0.5 - p.y / h)) : o); };
  const wallAt = (z, y = 0.645) => halfW(z, LEDGE + y) - LIN;
  /** How far out things can stand between two places along the cabin, at these heights. */
  const outTo = (z0, z1, ys) => Math.min(...[z0, (z0 + z1) / 2, z1].flatMap((z) => ys.map((y) => wallAt(z, y))));
  /** The ceiling's height over a place (the lining, or the lowered headliner). */
  const roofY = (z, x) => { let a = LEDGE + 0.9, b = TOP; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (halfW(z, m) - LIN > Math.abs(x)) a = m; else b = m; } return Math.min(a, HEADY); };
  /**
   * A long piece following the hull: sect(z) gives its outline there ([x, y], ...), one flat face between each two points.
   * tex: a spot's name, or a function as layOn takes.
   */
  const run = (z0, z1, sect, tex, o = {}) => {
    const n = Math.max(1, Math.ceil((z1 - z0) / (o.step ?? 0.24))), pos = [], mid = V(0, LEDGE + 0.9, 0);
    for (let k = 0; k < n; k++) {
      const za = z0 + ((z1 - z0) * k) / n, zb = z0 + ((z1 - z0) * (k + 1)) / n, A = sect(za), B = sect(zb);
      for (let i = 0; i + 1 < A.length; i++) {
        const p = V(A[i][0], A[i][1], za), q = V(A[i + 1][0], A[i + 1][1], za), r = V(B[i][0], B[i][1], zb), s = V(B[i + 1][0], B[i + 1][1], zb);
        const nn = q.clone().sub(p).cross(r.clone().sub(p)), c = p.clone().add(s).multiplyScalar(0.5); mid.z = c.z;
        const t = nn.dot(mid.clone().sub(c)) > 0 ? [p, q, r, r, q, s] : [p, r, q, q, r, s];
        for (const v of t) pos.push(v.x, v.y, v.z);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    if (o.lit) return void add("body", part(g, MAT.white, C(o.tint), { noAO: true, noOcclude: true }));
    return inPut(g, o.tint ? C(o.tint) : WHITE, typeof tex === "string" ? plainIn(tex) : tex, null, o);
  };
  /** A soft block to be bent (see "even"). */
  const bent = (w, h, d, o = {}) => soft(w, h, d, { ...o, even: true });
  const lamp = (geo, m, c = "#fff4dc") => { if (m) geo.applyMatrix4(m); add("body", part(geo, MAT.white, C(c), { noAO: true, noOcclude: true })); };
  const warp = (g, fn) => { const P = g.attributes.position, v = V(0, 0, 0); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); fn(v); P.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
  const WOODY = repeat(IN, IN.wood, 1.2, 0.5);
  const GLOSS = { mat: XMAT.wood }, SKIN = { mat: XMAT.leather };

  // ------------------------------------------------------------ seats
  // As far out as the hull allows: the cushion tucks in under the side ledge. (The aisle between stays as wide as the real one.)
  const inside = (y) => wallAt(cabinMid, y);
  let SX = CB.seatX ?? Math.min(wallAt(cabinMid) - SW / 2 - 0.1, inside(0.45) - SW / 2 - 0.02, inside(1.0) - SW / 2 - 0.04, inside(0.04) - 0.17, inside(0.2) - 0.2);
  // Backs as tall as the spec asks, but never through the curved hull near the ceiling.
  const backGap = (bl, z0, dz) => Math.min(...[[SW * 0.33, bl + 0.2], [SW / 2, bl]].map(([hx, u]) => { const y = LEDGE + 0.45 + u * Math.cos(0.22) + 0.03, z = z0 + dz * (0.2 + u * Math.sin(0.22)); return Math.min(halfW(z, y) - LIN - (SX + hx), HEADY - 0.06 - y); }));
  if (CB.seatX == null) SX -= Math.min(Math.max(0, ...CB.rows.map((row) => 0.025 - backGap(CB.backLen ?? 0.66, row.z, row.facing === "aft" ? 1 : -1))), Math.max(0, SX - SW / 2 - 0.3));
  const fitBack = (row) => { let bl = CB.backLen ?? 0.66; while (bl > 0.42 && backGap(bl, row.z, row.facing === "aft" ? 1 : -1) < 0.025) bl -= 0.01; return bl; };
  const TUCK = SX - SW / 2 < 0.36; // (a gap of under 0.7 m between the cushions)

  /** The side of an armrest, sculpted: seen from the side (z forward, y up). */
  const armShape = (wide) => {
    const s = new THREE.Shape(), y1 = 0.655, f = wide ? 0.27 : 0.23;
    s.moveTo(-0.25, 0.14); s.bezierCurveTo(-0.27, 0.35, -0.29, 0.5, -0.27, y1 - 0.015); s.lineTo(f - 0.09, y1); s.bezierCurveTo(f + 0.02, y1, f + 0.03, y1 - 0.06, f, 0.5); s.bezierCurveTo(f - 0.03, 0.34, f - 0.02, 0.24, f - 0.06, 0.14); s.closePath(); return s;
  };
  const seat = (m, { width = SW, rec = 0.22, backLen = 0.66, arms = [-1, 1], tuck = false, slim = 0 } = {}) => {
    const cy = 0.43, B = at(0, cy + 0.02, -0.2, -rec), bl = backLen, bw = slim ? width - 0.045 : width, bx = slim * 0.02, soft_ = LK.seat === "nuage";
    const lay = (geo, tex, mm, o = SKIN) => { inPut(geo, o.tint ? C(o.tint) : WHITE, typeof tex === "string" ? plainIn(tex) : tex, m.clone().multiply(mm), o); };
    const inB = (x, u, v, rz = 0) => B.clone().multiply(T(x, u, v)).multiply(new THREE.Matrix4().makeRotationZ(rz));
    // Shoulders narrow toward the headrest.
    const shoulders = (g, h, k = 0.16) => warp(g, (p) => { const t = clamp((p.y / h + 0.5 - 0.6) / 0.4, 0, 1); p.x *= 1 - k * t * t * (3 - 2 * t); });
    const H = bl + 0.07;
    lay(shoulders(bent(bw, H, 0.12, { r: 0.045, puff: 0.02, n: [4, 6] }), H), faceOn("seatB", "z", bw, H, "hide"), inB(bx, bl / 2 - 0.025, -0.05));
    for (const sx of [-1, 1]) lay(warp(bent(0.075, bl * 0.86, 0.085, { r: 0.036, n: [1, 5] }), (p) => { const t = clamp((p.y / (bl * 0.86) + 0.5 - 0.55) / 0.45, 0, 1); p.x -= sx * 0.03 * t * t; p.z -= 0.02 * t * t; }), "hide", inB(bx + sx * (bw / 2 - 0.036), bl * 0.45, -0.005, sx * -0.03));
    // The headrest: its own pad, a little wing each side.
    const rw = bw * (soft_ ? 0.7 : 0.78), rh = 0.2;
    lay(warp(bent(rw, rh, 0.09, { r: 0.036, puff: 0.012, n: [5, 2] }), (p) => { const t = Math.abs(p.x) / (rw / 2); p.z += 0.018 * t ** 3; p.y -= 0.018 * t ** 3 * (p.y > 0 ? 1 : 0); }), faceOn("rest", "z", rw, rh, "hide"), inB(bx, bl + 0.115, -0.064));
    // The shell behind.
    const sh = bl * 0.95;
    lay(shoulders(bent(bw * 0.95, sh, 0.034, { r: 0.015, n: [1, 5] }), sh), rearOn("shellB", bw * 0.95, sh, "shell"), inB(bx, bl * 0.485, -0.112));
    if (soft_) for (const sx of [-1, 1]) lay(box(0.012, 0.1, 0.05, 0, 0, 0), "accent", inB(bx + sx * rw * 0.32, bl + 0.02, -0.09)); // (the headrest tilts on its own arms)
    // The cushion rolls down at its front edge, under the knees.
    const cu = warp(bent(width, 0.14, 0.5, { r: 0.045, puff: 0.012, face: "y", n: [4, 6] }), (p) => { if (p.z > 0.08) p.y -= 0.055 * ((p.z - 0.08) / 0.17) ** 2; });
    lay(cu, faceOn("seatC", "y", width, 0.5, "hide"), at(0, cy - 0.05, 0.05, -0.05));
    if (LK.legrest) {
      lay(soft(width * 0.84, 0.2, 0.05, { r: 0.022, puff: 0.006, n: [2, 2] }), "hide", at(0, cy - 0.215, 0.235, 0.06));
      if (LK.strap) lay(box(0.012, 0.07, 0.006, 0, 0, 0), "accent", at(0, cy - 0.2, 0.266, 0.06));
    }
    for (const sx of arms) {
      // Tucked: the armrest slides down inside the edge of the cushion, clear of a narrow aisle.
      if (tuck) { lay(soft(0.05, 0.03, 0.4, { r: 0.012 }), "shell", at(sx * (width / 2 - 0.034), cy + 0.03, -0.01)); continue; }
      const ax = sx * (width / 2 + 0.03), wide = LK.arm === "wide";
      const side = new THREE.ExtrudeGeometry(armShape(wide), { depth: 0.056, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 5 }).applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).applyMatrix4(T(0.028, 0, 0)); side.deleteAttribute("uv"); // (the shape's x points forward)
      lay(side, "hide", at(ax, -0.012, 0));
      lay(soft(0.084, 0.034, 0.41, { r: 0.016 }), "hide", at(ax, cy + 0.228, -0.03)); // the padded top
      lay(box(0.082, 0.01, 0.4, 0, 0, 0), "accent", at(ax, cy + 0.207, -0.03));
    }
    // What it stands on.
    if (LK.base === "float") { lay(soft(0.2, 0.06, 0.3, { r: 0.02 }), "shell", at(0, cy - 0.15, 0)); lay(soft(0.09, cy - 0.16, 0.24, { r: 0.03 }), "accent", at(0, (cy - 0.16) / 2 + 0.01, -0.02)); lay(soft(0.3, 0.02, 0.4, { r: 0.008 }), "shell", at(0, 0.011, 0)); }
    else { const bh = cy - 0.12, k = LK.base === "taper" ? 0.34 : 0.1; lay(warp(bent(0.33, bh, 0.42, { r: 0.02, n: [1, 1] }), (p) => { const t = 0.5 - p.y / bh; p.x *= 1 - k * t; p.z = p.z * (1 - k * 0.6 * t) - 0.02 * t; }), "shell", at(0, bh / 2 + 0.012, 0.005)); lay(box(id === "pc12" ? 0.27 : 0.3, 0.014, 0.4, 0, 0, 0), "accent", at(0, 0.007, 0)); }
  };
  const pax = [];
  const inOut = (row, side) => (row.facing === "aft" ? side : -side);
  for (const row of CB.rows) {
    const bl = fitBack(row), aft = row.facing === "aft";
    for (const side of [1, -1]) {
      if (row.sides && !row.sides.includes(side)) continue;
      seat(at(side * SX, LEDGE, row.z, 0, aft ? Math.PI : 0), { arms: [inOut(row, side)], backLen: bl, tuck: TUCK, slim: SW < 0.42 ? -inOut(row, side) : 0 });
      pax.push({ x: side * SX, z: row.z, aft });
    }
  }

  // ------------------------------------------------------------ small things that make it lived in
  const pillow = (m, k = 1, pic = "pillow") => { const w = 0.38 * k, h = 0.36 * k; inPut(warp(bent(w, h, 0.1, { r: 0.045, puff: 0.045, n: [4, 4] }), (p) => { const t = Math.abs(p.x / w) * 2, u = Math.abs(p.y / h) * 2; p.x *= 1 - 0.07 * (1 - u * u); p.y *= 1 - 0.07 * (1 - t * t); }), WHITE, (q) => q.map((p) => inPlace(IN, IN[pic], 0.5 + p.x / w, 0.5 - p.y / h)), m); };
  const flowers = (x, y, z) => {
    plain(new THREE.CylinderGeometry(0.045, 0.034, 0.085, 14), "piano", T(x, y + 0.043, z), GLOSS);
    for (const [a, l] of [[0.5, 0.17], [2.4, 0.15], [4.2, 0.16]]) { const g = soft(0.045, 0.006, l, { r: 0.003, n: [1, 1] }); warp(g, (p) => { p.x *= Math.cos((p.z / l) * 2.6); p.y += 0.05 - 0.9 * (p.z / l) ** 2 * l; }); plain(g, "leaf", at(x + Math.sin(a) * l * 0.42, y + 0.1, z + Math.cos(a) * l * 0.42, 0, a)); }
    for (const s of [-1, 1]) {
      const p = (t) => V(x - Math.sign(x) * 0.13 * t * t, y + 0.08 + 0.3 * Math.sin(t * 2), z + s * (0.02 + 0.1 * t));
      for (let k = 0; k < 4; k++) plain(cylinderBetween(p(k / 4), p((k + 1) / 4), 0.003, 4), "leaf");
      // Five open flowers along each stem, turned to the aisle: pale at the edge, deep in the middle.
      for (let k = 0; k < 5; k++) {
        const c = p(0.4 + k * 0.15), f = -Math.sign(x) * (1.2 + (k % 2) * 0.5) + s * 0.4, size = 1.15 - k * 0.1, up = 0.1 + (k % 2) * 0.25;
        for (let j = 0; j < 5; j++) {
          const g = warp(new THREE.CircleGeometry(0.021 * size, 8).applyMatrix4(new THREE.Matrix4().makeScale(j % 2 ? 1.05 : 0.7, 1, 1)), (q) => { q.y += 0.02 * size; q.z += 6 * (q.x * q.x) + 0.25 * Math.max(0, q.y); }).applyMatrix4(new THREE.Matrix4().makeRotationZ((j / 5) * Math.PI * 2 + 0.3)); g.deleteAttribute("uv");
          plain(g, "fabric", at(c.x, c.y, c.z, up, f), { noOcclude: true, tint: j % 2 ? "#c98fb2" : "#b8709c" });
        }
        const mid = new THREE.SphereGeometry(0.0065 * size, 6, 4); mid.deleteAttribute("uv"); plain(mid, "petal", at(c.x, c.y, c.z, up, f).multiply(T(0, 0, 0.004)));
      }
    }
  };
  const glassOf = (x, y, z, wine = false) => { const g = wine ? new THREE.LatheGeometry([[0.026, 0], [0.026, 0.004], [0.004, 0.008], [0.004, 0.075], [0.02, 0.1], [0.026, 0.13], [0.022, 0.165]].map(([r, h]) => new THREE.Vector2(r, h)), 10) : new THREE.CylinderGeometry(0.03, 0.026, 0.085, 12, 1, true).applyMatrix4(T(0, 0.043, 0)); g.deleteAttribute("uv"); g.applyMatrix4(T(x, y, z)); add("body", part(g, XMAT.glass, C("#ffffff"), { noAO: true, noOcclude: true })); };
  const BOOK = `#${C(CB.pal.pillow).multiplyScalar(0.4).getHexString()}`; // (a cover in the cushions' colour)
  const book = (x, y, z, ry, c, k = 1) => plain(box(0.17 * k, 0.018, 0.23 * k, 0, 0, 0), "gloss", at(x, y + 0.009, z, 0, ry), { tint: c });
  const cupSet = (x, y, z) => { add("body", part(new THREE.CylinderGeometry(0.052, 0.036, 0.008, 14).applyMatrix4(T(x, y + 0.004, z)), MAT.white, C("#f6f4ef"), { ...INSIDE, spot: "gloss", lit: false })); add("body", part(new THREE.CylinderGeometry(0.034, 0.022, 0.05, 12).applyMatrix4(T(x, y + 0.033, z)), MAT.white, C("#f6f4ef"), { ...INSIDE, spot: "gloss", lit: false })); };
  const tableLamp = (x, y, z) => { plain(new THREE.CylinderGeometry(0.035, 0.045, 0.012, 14), "accent", T(x, y + 0.006, z)); plain(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 8), "accent", T(x, y + 0.09, z)); plain(box(0.106, 0.004, 0.004, 0, 0, 0), "accent", T(x, y + 0.176, z)); lamp(new THREE.CylinderGeometry(0.045, 0.062, 0.1, 16, 1, true), T(x, y + 0.21, z), "#ffe2b4"); };
  /** A screen on a flat place: which way it faces is the matrix's +z. */
  const screen = (w, m, pic = "film") => { plain(soft(w + 0.03, w * 0.5625 + 0.03, 0.022, { r: 0.008 }), "piano", m, GLOSS); inPut(new THREE.PlaneGeometry(w, w * 0.5625), WHITE, faceOn(pic, "z", w, w * 0.5625), m.clone().multiply(T(0, 0, 0.0125)), { mat: XMAT.display, noAO: true, noOcclude: true, screen: true }); };

  // ------------------------------------------------------------ tables between facing seats
  const tableTop = (w, l, m) => { inPut(soft(w, 0.024, l, { r: 0.011, face: "y", n: [1, 1] }), WHITE, faceOn(LK.tableStone ? "stone" : "table", "y", w, l, LK.tableStone ? "piano" : "veneer"), m, GLOSS); plain(box(w + 0.006, 0.008, l + 0.006, 0, 0, 0), "accent", m.clone().multiply(T(0, -0.005, 0))); };
  for (const tz of CB.tables ?? []) for (const side of [1, -1]) {
    const has = (q) => !q.sides || q.sides.includes(side), fore = CB.rows.filter((q) => has(q) && q.z > tz && q.facing === "aft").map((q) => q.z), aftZ = CB.rows.filter((q) => has(q) && q.z < tz && q.facing !== "aft").map((q) => q.z);
    if (!fore.length || !aftZ.length) continue;
    const tl = Math.min(0.56, Math.min(...fore) - Math.max(...aftZ) - 0.54), y = LEDGE + 0.672; // (room for a tall pilot's knees while sitting down)
    tableTop(0.4, tl, at(side * (SX + 0.07), y, tz));
    // (The post reaches the wall, all the way up: it hung in the air in the widest cabins.)
    const wallIn = wallAt(tz, 0.49) + 0.012, postIn = Math.min(SX + 0.24, wallAt(tz, 0.3) - 0.03) - 0.0175, pw = Math.max(0.035, wallIn - postIn);
    plain(soft(pw, 0.34, 0.14, { r: 0.014 }), "veneer", at(side * (postIn + pw / 2), LEDGE + 0.49, tz), GLOSS);
    if (side === (id.length % 2 ? 1 : -1) || !fore.length) { book(side * (SX + 0.02), y + 0.012, tz - 0.06, 0.3, BOOK); cupSet(side * (SX - 0.02), y + 0.012, tz + 0.14); } else { glassOf(side * (SX - 0.03), y + 0.012, tz + 0.1); }
  }

  // ------------------------------------------------------------ things that stand along a side
  // Each tells how far in it comes (edge), for the way through past it.
  const zones = [], lounge = [];
  const zone = (side, z0, z1, edge) => zones.push({ side, z0, z1, edge });
  const F = (side) => (side > 0 ? -Math.PI / 2 : Math.PI / 2); // turned to face across the cabin from that side
  for (const [z0, z1, side] of CB.sofas ?? []) {
    const out = Math.min(wallAt((z0 + z1) / 2), wallAt((z0 + z1) / 2, 0.02)), dS = CB.sofaDepth ?? 0.72, x = side * (out - dS / 2), bk = dS / 2 - 0.175 + (0.72 - dS) * 0.4, cd = dS - 0.16, n = z1 - z0 > 1.5 ? 3 : 2, arm = 0.07, w = (z1 - z0 - 2 * arm) / n;
    for (let k = 0; k < n; k++) {
      const z = z0 + arm + (k + 0.5) * w;
      inPut(soft(w - 0.004, 0.15, cd, { r: 0.045, puff: 0.014, face: "y", n: [5, 4] }), WHITE, faceOn("sofa", "y", w, cd, "cloth"), at(x, LEDGE + 0.36, z, 0, F(side)));
      inPut(soft(w - 0.004, 0.46, 0.14, { r: 0.045, puff: 0.018, n: [5, 4] }), WHITE, faceOn("sofa", "z", w, 0.5, "cloth"), at(x + side * bk, LEDGE + 0.62, z, -0.12, F(side)));
    }
    for (const z of [z0 + arm / 2, z1 - arm / 2]) { plain(soft(dS - 0.1, 0.42, arm, { r: 0.03, n: [2, 2] }), "shell", at(x + side * 0.02, LEDGE + 0.36, z), SKIN); plain(box(cd, 0.012, arm - 0.02, 0, 0, 0), "veneer", at(x, LEDGE + 0.574, z), GLOSS); }
    plain(soft(dS - 0.22, 0.26, z1 - z0 - 0.06, { r: 0.012 }), "shell", at(x + side * 0.02, LEDGE + 0.155, (z0 + z1) / 2), SKIN);
    plain(box(0.008, 0.012, z1 - z0 - 0.1, 0, 0, 0), "accent", at(x - side * (dS / 2 - 0.126), LEDGE + 0.27, (z0 + z1) / 2));
    // Cushions in the middle, between the two places to sit; a folded throw over one end.
    if (n === 3) for (const [dz, k] of [[-0.12, 1], [0.16, 0.9]]) pillow(at(x + side * (0.06 - 0.05 * (k < 1)), LEDGE + 0.6, (z0 + z1) / 2 + dz, -0.3, F(side) + dz), k);
    if (LK.throw && n === 3) { const zt = side > 0 ? z0 + arm + w * 0.5 : z1 - arm - w * 0.5, tw = w * 0.62; inPut(soft(tw, 0.155, cd + 0.025, { r: 0.05, puff: 0.018, face: "y", n: [3, 4] }), WHITE, plainThrow(), at(x, LEDGE + 0.364, zt, 0, F(side))); inPut(soft(tw, 0.475, 0.16, { r: 0.05, puff: 0.02, n: [3, 4] }), WHITE, plainThrow(), at(x + side * (bk - 0.002), LEDGE + 0.622, zt, -0.12, F(side))); }
    zone(side, z0, z1, out - dS);
    for (const z of [z0 + 0.36, z1 - 0.36]) lounge.push({ x: side * (out - Math.max(0.36, dS - 0.33)), z, side });
  }
  function plainThrow() { const r = IN.throw; return (q) => q.map((p) => inPlace(IN, r, p.x / 0.7 + 0.5, 0.5 - (p.y + p.z) / 1.0)); }
  for (const [z0, z1, side] of CB.beds ?? []) {
    // The bed: a wooden box, mattress, duvet and folded throw, pillows at the head end (aft), a padded headboard, a lamp.
    const out = outTo(z0, z1, [0.03, 0.3, 0.6]) - 0.01, w = 0.98, x = side * (out - w / 2), L = z1 - z0, zc = (z0 + z1) / 2;
    plain(box(w - 0.06, 0.24, L - 0.04, 0, 0, 0), "veneer", at(x + side * 0.03, LEDGE + 0.12, zc), GLOSS);
    plain(box(0.006, 0.01, L - 0.06, 0, 0, 0), "accent", at(x - side * (w / 2 - 0.058), LEDGE + 0.225, zc));
    lamp(box(0.004, 0.006, L - 0.1, 0, 0, 0), at(x - side * (w / 2 - 0.075), LEDGE + 0.012, zc), "#ffdca8");
    inPut(soft(w, 0.2, L - 0.02, { r: 0.05, puff: 0.02, face: "y", n: [4, 6] }), WHITE, faceOn("linen", "y", w, L, "linenS"), at(x, LEDGE + 0.335, zc));
    inPut(soft(w + 0.02, 0.15, L * 0.62, { r: 0.05, puff: 0.03, face: "y", n: [5, 6] }), WHITE, faceOn("linen", "y", w, L * 0.62, "linenS"), at(x - side * 0.01, LEDGE + 0.372, z1 - L * 0.32));
    inPut(soft(w + 0.05, 0.17, 0.5, { r: 0.045, puff: 0.022, face: "y", n: [6, 3] }), WHITE, plainThrow(), at(x - side * 0.016, LEDGE + 0.397, z1 - 0.42));
    for (const s of [-1, 1]) pillow(at(x + s * 0.24, LEDGE + 0.55, z0 + 0.2, -1.05, 0), 1.18, "linen");
    pillow(at(x + side * 0.02, LEDGE + 0.6, z0 + 0.36, -0.85, 0.1), 0.95); pillow(at(x + side * 0.2, LEDGE + 0.6, z0 + 0.34, -0.8, -0.15), 0.85);
    inPut(soft(w, 0.62, 0.07, { r: 0.03, puff: 0.02, n: [6, 3] }), WHITE, faceOn("sofa", "z", w * 1.05, 0.62, "cloth"), at(x, LEDGE + 0.62, z0 - 0.02));
    zone(side, z0 - 0.05, z1, out - w - 0.02);
    lounge.push({ x: side * (out - w + 0.2), z: zc + 0.1, side, rec: 0.02 });
  }
  /** A cabinet along a side: how tall, how deep. */
  const cabinet = (z0, z1, side, h, dp, o = {}) => {
    const out = outTo(z0, z1, h > 1 ? [0.03, 0.4, 0.8, 1.1, h] : [0.03, h * 0.6, h]) - 0.015, d = Math.min(dp, out - 0.1), x = side * (out - d / 2), L = z1 - z0, zc = (z0 + z1) / 2, f = x - (side * d) / 2;
    // (Its foot goes 6 mm into the floor: level with it, the two flashed.)
    inPut(new THREE.BoxGeometry(L, h + 0.006, d), WHITE, (q, c, n) => (h > 1 && Math.abs(n.x) > 0.55 ? q.map((p) => inPlace(IN, IN.bulk, 0.5 + p.z / 0.9, 0.5 - p.y / h)) : n.z > 0.55 ? q.map((p) => inPlace(IN, IN.bulk, 0.5 + (p.y / Math.max(h, 1.0)) * (h > 1 ? 0 : 1) + (h > 1 ? p.x / L : 0), h > 1 ? 0.5 - p.y / h : 0.5 + p.x / L)) : plainIn("veneer")()), at(x, LEDGE + h / 2 - 0.003, zc, 0, F(side)), GLOSS);
    const n = Math.max(1, Math.round(L / 0.5));
    for (let k = 0; k < n; k++) { const zz = z0 + (L * (k + 0.5)) / n; if (k) plain(box(0.004, h - 0.08, 0.005, 0, 0, 0), "piano", at(f - side * 0.001, LEDGE + h / 2, z0 + (L * k) / n)); plain(box(0.012, 0.012, Math.min(0.16, L / n - 0.1), 0, 0, 0), "accent", at(f - side * 0.008, LEDGE + (h > 1 ? 1.0 : h - 0.12), zz)); }
    plain(box(0.01, 0.055, L - 0.02, 0, 0, 0), "piano", at(f + side * 0.01, LEDGE + 0.0225, zc)); // the kick plate
    if (h < 1) { inPut(soft(L + 0.02, 0.026, d + 0.02, { r: 0.011, face: "y", n: [1, 1] }), WHITE, faceOn(o.top ?? "stone", "y", L, d, o.top === "table" ? "veneer" : "gloss"), at(x - side * 0.004, LEDGE + h + 0.012, zc, 0, F(side)), GLOSS); lamp(box(0.004, 0.005, L - 0.06, 0, 0, 0), at(f - side * 0.006, LEDGE + h - 0.006, zc), "#ffe6bd"); }
    zone(side, z0, z1, out - d - 0.02);
    return { x, y: LEDGE + h + 0.025, zc, out, d, L };
  };
  for (const q of CB.credenzas ?? []) {
    const c = cabinet(q.z0, q.z1, q.side, q.big ? 0.56 : 0.66, q.depth ?? 0.34, { top: id === "falcon8x" || q.big ? "table" : "stone" });
    if (q.screen) {
      const mw = Math.min(q.big ? 1.3 : 0.86, c.L - 0.35), mh = mw * 0.5625, zt = q.flowers ? c.zc + 0.12 : c.zc, my = c.y + 0.03 + mh / 2, mx = q.side * (outTo(zt - mw / 2, zt + mw / 2, [my - mh / 2 - LEDGE, my - LEDGE, my + mh / 2 - LEDGE]) - 0.03);
      screen(mw, at(mx, my, zt, 0, F(q.side)));
      if (q.big) for (const s of [-1, 1]) plain(soft(0.09, mh, 0.05, { r: 0.012 }), "piano", at(mx, my, zt + s * (mw / 2 + 0.09), 0, F(q.side)), GLOSS); // (its loudspeakers)
    }
    if (q.flowers) flowers(c.x + q.side * 0.02, c.y, q.z0 + 0.2);
    if (q.books) { book(c.x, c.y, c.zc + 0.2, 0.2, "#1e2a3c", 1.15); book(c.x + 0.01, c.y + 0.018, c.zc + 0.19, 0.45, "#efece6", 0.95); book(c.x, c.y, c.zc - 0.3, -0.3, BOOK, 1.1); if (!q.flowers) tableLamp(c.x + q.side * 0.05, c.y, q.z1 - 0.22); }
    if (!q.books && !q.screen) { glassOf(c.x, c.y, q.z1 - 0.2, true); glassOf(c.x + 0.03, c.y, q.z1 - 0.29, true); book(c.x, c.y, c.zc, 0.2, "#efece6"); }
  }
  for (const [z0, z1, side] of CB.closets ?? []) cabinet(z0, z1, side, Math.min(1.46, HEADY - LEDGE - 0.12), 0.38);
  if (CB.vanity) {
    // Behind the last bulkhead: a washstand with a lit mirror.
    const [z0, z1, side] = CB.vanity, c = cabinet(z0, z1, side, 0.82, 0.4), mz = c.zc, mw = Math.min(0.62, c.L - 0.2), mh = 0.52, my = c.y + 0.12 + mh / 2, mx = side * (outTo(mz - mw / 2, mz + mw / 2, [my - mh / 2 - LEDGE, my + mh / 2 - LEDGE]) - 0.03);
    plain(soft(mw, mh, 0.014, { r: 0.006 }), "metal", at(mx, my, mz, 0, F(side)), { tint: "#dfe6ea" });
    for (const s of [-1, 1]) lamp(box(0.012, mh, 0.018, 0, 0, 0), at(mx - side * 0.012, my, mz + s * (mw / 2 + 0.014)));
    plain(new THREE.CylinderGeometry(0.15, 0.09, 0.05, 20, 1, true), "gloss", T(c.x, c.y + 0.02, mz)); plain(new THREE.CylinderGeometry(0.1, 0.1, 0.004, 18), "gloss", T(c.x, c.y + 0.004, mz), { tint: "#d9dcde" });
    plain(cylinderBetween(V(c.x + side * 0.12, c.y, mz), V(c.x + side * 0.12, c.y + 0.17, mz), 0.009, 8), "accent"); plain(cylinderBetween(V(c.x + side * 0.12, c.y + 0.165, mz), V(c.x + side * 0.02, c.y + 0.15, mz), 0.008, 8), "accent");
    for (const [dz, col] of [[0.3, "#caa25a"], [0.36, "#7d95a6"]]) if (c.L > 0.85) plain(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10), "gloss", T(c.x + side * 0.08, c.y + 0.05, mz + dz), { tint: col });
  }
  // The table for four: two seats abreast each side of it, across from the long cabinet.
  for (const { side, fore, aft } of CB.dining ?? []) {
    const w = 0.5, x1 = Math.min(outTo(aft - 0.5, fore + 0.5, [0.45, 1.0]) - w / 2 - 0.05, wallAt((fore + aft) / 2) - w / 2 - 0.1, outTo(aft - 0.25, fore + 0.25, [0.02]) - 0.18), x0 = x1 - w - 0.02, bl = CB.backLen ?? 0.66, tz = (fore + aft) / 2;
    for (const [z, back] of [[fore, true], [aft, false]]) {
      const ry = back ? Math.PI : 0, a = inOut({ facing: back ? "aft" : "" }, side);
      seat(at(side * x1, LEDGE, z, 0, ry), { width: w, arms: [], backLen: bl }); seat(at(side * x0, LEDGE, z, 0, ry), { width: w, arms: [a], backLen: bl });
      pax.push({ x: side * x0, z, aft: back });
      pillow(at(side * x1, LEDGE + 0.62, z + (back ? 0.02 : -0.02), -0.28, ry), 0.85); // (the window seats have their cushions out)
    }
    const y = LEDGE + 0.672, out = wallAt(tz, 0.62), inn = x0 - 0.12, tw = out - inn, tl = Math.min(0.62, fore - aft - 0.56);
    tableTop(tw, tl, at(side * (inn + tw / 2), y, tz));
    for (const x of [Math.min(out - 0.12, wallAt(tz, 0.01) - 0.1), inn + 0.3]) { plain(soft(0.07, 0.62, 0.1, { r: 0.02 }), "accent", at(side * x, LEDGE + 0.34, tz)); plain(soft(0.16, 0.02, 0.24, { r: 0.008 }), "accent", at(side * x, LEDGE + 0.012, tz)); }
    book(side * (x0 + 0.05), y + 0.012, tz + 0.02, 0.5, "#efece6", 1.2); book(side * (x0 + 0.06), y + 0.03, tz + 0.02, 0.25, BOOK, 0.9);
    for (const s of [-1, 1]) glassOf(side * (x1 + 0.02), y + 0.012, tz + s * 0.12, true);
    cupSet(side * (x1 - 0.16), y + 0.012, tz - 0.14);
    zone(side, aft - 0.45, fore + 0.45, x0 - w / 2 - 0.07);
  }
  if (CB.cases) {
    // Luggage behind the last seats, held by a net in the real ones.
    const z = CB.lavZ + 0.24;
    for (const [side, c, h, d] of [[1, "#5a1f1c", 0.52, 0.3], [-1, "#2c3440", 0.6, 0.32]]) {
      const x = side * (outTo(z - 0.12, z + 0.12, [0.05, h]) - d / 2 - 0.02); if (Math.abs(x) - d / 2 < 0.2) continue;
      const g = soft(d, h, 0.22, { r: 0.04, n: [6, 1] }); plain(warp(g, (p) => { if (Math.abs(p.z) > 0.1) p.z *= 1 + 0.035 * Math.cos((p.x / d) * Math.PI * 12); }), "leather", at(x, LEDGE + h / 2 + 0.03, z), { tint: c });
      for (const s of [-1, 1]) plain(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), "piano", T(x + s * d * 0.36, LEDGE + 0.02, z + 0.07));
      plain(box(d * 0.4, 0.012, 0.02, 0, 0, 0), "accent", at(x, LEDGE + h + 0.045, z));
    }
  }

  // ------------------------------------------------------------ the way through
  // How far you can go each side at a place along the cabin: past the seats, a sofa, the table for four...
  const freeHalf = Math.min(aisleHalf + 0.08, SX - SW / 2 - (TUCK ? 0 : 0.07));
  const edgeAt = (side, z) => { const e = zones.filter((q) => q.side === side && z > q.z0 && z < q.z1).map((q) => q.edge), row = CB.rows.some((r) => (!r.sides || r.sides.includes(side)) && Math.abs(r.z - z) < 0.55); if (row) e.push(freeHalf); return e.length ? Math.min(...e) : null; };
  const freeAt = (z) => { const l = edgeAt(1, z), r = edgeAt(-1, z), L = Math.min(l ?? freeHalf, freeHalf), R = Math.min(r ?? freeHalf, freeHalf); return [-(L < freeHalf - 0.05 ? Math.min(r ?? freeHalf, 0.95) : R), R < freeHalf - 0.05 ? Math.min(l ?? freeHalf, 0.95) : L]; };

  // ------------------------------------------------------------ bulkheads
  // (Between two windows, never across one.)
  const winZ = [...S.windows.left, ...S.windows.right], cross = (z) => Math.min(...winZ.map((w) => Math.abs(w - z)));
  for (const q of CB.walls ?? []) {
    let best = q.z, far = Math.min(cross(q.z), (S.windows.w ?? 0.3) / 2 + 0.08) - 0.001; for (let d = 0.01; d < 0.3; d += 0.01) for (const z of [q.z - d, q.z + d]) { const f = Math.min(cross(z), (S.windows.w ?? 0.3) / 2 + 0.08); if (f > far + 0.004) { far = f; best = z; } }
    if (process.env.KIT_CABIN) console.log(`WALL ${id} ${q.z} -> ${best.toFixed(2)} window ${cross(best).toFixed(2)}`); q.z = +best.toFixed(3);
  }
  for (const q of CB.walls ?? []) {
    const t = 0.045, near = [-0.35, -0.2, 0, 0.2, 0.35].map((d) => freeAt(q.z + d)), x0 = Math.min(...near.map((f) => f[0])), x1 = Math.max(...near.map((f) => f[1])), yb = LEDGE - 0.005;
    for (const side of [1, -1]) {
      const inn = side > 0 ? x1 : -x0, top = Math.min(roofY(q.z - t / 2, inn), roofY(q.z + t / 2, inn)) + 0.004, sh = new THREE.Shape(), n = 14;
      if (outTo(q.z - t, q.z + t, [0.1, 1.0]) - inn < 0.06) continue;
      sh.moveTo(inn, yb); const pts = [];
      for (let k = 0; k <= n; k++) { const y = yb + ((top - yb) * k) / n; pts.push([Math.max(inn, Math.min(halfW(q.z - t / 2, y), halfW(q.z + t / 2, y)) - LIN + 0.012), y]); }
      for (const p of pts) sh.lineTo(...p); sh.lineTo(inn + 0.05, top); sh.quadraticCurveTo(inn, top, inn, top - 0.07); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 4 }).applyMatrix4(T(0, 0, -t / 2)); g.deleteAttribute("uv");
      if (side < 0) { for (const a of [g.attributes.position, g.attributes.normal]) for (let i = 0; i < a.count; i += 3) { for (let k = 0; k < 3; k++) a.setX(i + k, -a.getX(i + k)); const v = [a.getX(i), a.getY(i), a.getZ(i)]; a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, ...v); } }
      const o = plainIn("veneer")();
      inPut(g, WHITE, (p, c, nn) => (Math.abs(nn.z) > 0.55 ? p.map((v) => inPlace(IN, IN.bulk, (Math.abs(v.x) - inn) / 0.75, 1 - (v.y - LEDGE) / 1.85)) : o), T(0, 0, q.z), GLOSS);
      for (const s of [-1, 1]) plain(box(0.008, top - yb - 0.09, 0.006, 0, 0, 0), "accent", at(side * (inn + 0.012), (top + yb) / 2 - 0.04, q.z + s * (t / 2 + 0.002)));
      // Its screen looks at the seats before it (or behind, at the front of the cabin).
      if (q.screen === side) { const f = q.z > cabinMid + 1 && !q.fwd ? -1 : 1, y = LEDGE + 1.36, room = outTo(q.z - 0.05, q.z + 0.05, [1.2, 1.5]) - inn, w = Math.min(0.62, room - 0.08); if (w > 0.25) screen(w, at(side * (inn + room / 2), y, q.z + f * (t / 2 + 0.012), 0, f > 0 ? 0 : Math.PI), f > 0 ? "film" : "monitor"); }
    }
  }

  // ------------------------------------------------------------ the ledge under the windows, and the wall below it
  const doorL = [D.z0 - 0.1, D.z1 + 0.1], gal = [CB.galleyZ - 0.34, CB.galleyZ + 0.32];
  const cuts = (side) => [side > 0 ? doorL : gal, ...zones.filter((q) => q.side === side && !(CB.dining ?? []).some((d) => d.side === side && d.aft - 0.45 === q.z0)).map((q) => [q.z0 - 0.01, q.z1 + 0.01]), ...(CB.walls ?? []).map((q) => [q.z - 0.03, q.z + 0.03])].sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    let z = Math.max(K.zLin1 + 0.68, floorEnd + 0.12), end = CK.bulkheadZ - (CB.galleyZ < cabinMid || D.z0 < cabinMid ? 0.3 : 0.06);
    while (wallAt(z) < wallAt(cabinMid) - 0.16 && z < cabinMid) z += 0.05; // (it stops before the tapering tail)
    const parts = [];
    for (const [a, b] of cuts(side)) { if (Math.min(a, end) - z > 0.45) parts.push([z, Math.min(a, end)]); z = Math.max(z, b); }
    if (end - z > 0.45) parts.push([z, end]);
    // (No short stumps where nobody sits.)
    for (let k = parts.length - 1; k >= 0; k--) { const [a, b] = parts[k]; if (b - a < 1.4 && !pax.some((p) => Math.sign(p.x) === side && p.z > a - 0.1 && p.z < b + 0.1)) parts.splice(k, 1); }
    const yT = LEDGE + 0.668, L0 = (zz) => side * (wallAt(zz) - 0.115), L1 = (zz) => side * (wallAt(zz, 0.668) + 0.01);
    for (const [a, b] of parts) {
      const top = LK.ledge === "wood" ? WOODY : "ledge";
      run(a, b, (zz) => [[L1(zz), yT], [L0(zz) + side * 0.012, yT]], top, { ...GLOSS, step: LK.ledge === "wood" ? 0.3 : 0.24 });
      run(a, b, (zz) => [[L0(zz) + side * 0.012, yT], [L0(zz), yT - 0.012], [L0(zz), yT - 0.034]], "ledge", GLOSS);
      run(a, b, (zz) => [[L0(zz), yT - 0.034], [L0(zz) + side * 0.003, yT - 0.044]], "accent");
      run(a, b, (zz) => [[L0(zz) + side * 0.003, yT - 0.044], [L0(zz) + side * 0.02, yT - 0.12], [side * (wallAt(zz, 0.5) + 0.02), yT - 0.15]], "lower");
      lamp2(a + 0.03, b - 0.03, (zz) => [[L0(zz) + side * 0.022, yT - 0.122], [L0(zz) + side * 0.032, yT - 0.126]]);
      for (const zz of [a, b]) { const s = new THREE.Shape([[wallAt(zz) + 0.008, 0.668], [wallAt(zz) - 0.103, 0.668], [wallAt(zz) - 0.115, 0.656], [wallAt(zz) - 0.115, 0.624], [wallAt(zz) - 0.095, 0.548], [wallAt(zz, 0.5), 0.518]].map(([x, y]) => new THREE.Vector2(side * x, LEDGE + y))); const g = new THREE.ShapeGeometry(s); g.deleteAttribute("uv"); plain(g, "lower", T(0, 0, zz)); }
    }
    const seated = pax.filter((p) => Math.sign(p.x) === side && Math.abs(Math.abs(p.x) - SX) < 0.2);
    const free = (zz, h) => parts.some(([a, b]) => zz - h > a && zz + h < b);
    // Cup holders and controls by each seat, let into the ledge.
    for (const p of seated) { const zz = p.z + (p.aft ? -0.3 : 0.3); if (!free(zz, 0.13)) continue; const x = side * (wallAt(zz) - 0.052); inPut(new THREE.BoxGeometry(0.1, 0.006, 0.24), WHITE, faceOnTurned("cup", 0.1, 0.24, side), at(x, yT + 0.002, zz), GLOSS); }
    // The wall panel between two facing seats (or ahead of one), each jet's own shape.
    const bays = [];
    for (const p of seated.filter((q) => !q.aft)) { const f = seated.filter((q) => q.aft && q.z > p.z).sort((a, b) => a.z - b.z)[0]; bays.push(f && f.z - p.z < 1.8 ? [p.z - 0.18, f.z + 0.18] : [p.z - 0.18, p.z + 0.62]); }
    for (let [a, b] of bays) {
      const pt = parts.find(([q, r]) => (a + b) / 2 > q && (a + b) / 2 < r); if (!pt) continue;
      a = Math.max(a, pt[0]); b = Math.min(b, pt[1]); if (b - a < 0.4) continue;
      const ys = [0.03, 0.14, 0.26, 0.38, 0.51];
      run(a, b, (zz) => ys.map((y) => [side * (wallAt(zz, y) - 0.018), LEDGE + y]), (q) => q.map((v) => inPlace(IN, IN.side, (v.z - a) / (b - a), 1 - (v.y - LEDGE - 0.03) / 0.48)), { step: 0.12 });
      // (Phenom 100: the storage bin stands out from it, lid level with the ledge.)
      if (LK.side === "bin" && b - a > 1.1) { const zm = (a + b) / 2, w = 0.115, x = side * (wallAt(zm) - 0.075); inPut(soft(w, 0.36, 0.44, { r: 0.03, n: [2, 4] }), WHITE, plainIn("cloth"), at(x, LEDGE + 0.51, zm), SKIN); plain(box(0.05, 0.005, 0.05, 0, 0, 0), "accent", at(x - side * 0.03, LEDGE + 0.692, zm)); }
    }
  }
  function lamp2(a, b, sect, c = "#fff0d2") { if (b > a) run(a, b, sect, null, { lit: true, tint: c }); }
  /** The top face of a flat piece whose picture lies along the cabin. */
  function faceOnTurned(place, w, l, side) { const o = plainIn("piano")(); return (q, c, n) => (n.y > 0.55 ? q.map((p) => inPlace(IN, IN[place], 0.5 + p.z / l, 0.5 - (side * p.x) / w)) : o); }

  // ------------------------------------------------------------ slim lights between the windows (HondaJet)
  if (LK.slits) for (const side of [1, -1]) { const zs = S.windows[side > 0 ? "left" : "right"], yc = S.windows.yc; for (let k = 0; k + 1 < zs.length; k++) { const z = (zs[k] + zs[k + 1]) / 2; if (side > 0 && z > D.z0 - 0.12) continue; const col = (w, gap) => (zz) => [-0.13, -0.05, 0.05, 0.13].map((d) => [side * (halfW(zz, yc + d) - LIN - gap), yc + d]); run(z - 0.032, z + 0.032, col(0, 0.007), "accent", { step: 0.07 }); run(z - 0.024, z + 0.024, col(0, 0.01), null, { lit: true, tint: "#ffffff", step: 0.05 }); } }

  // ------------------------------------------------------------ ceiling
  {
    const z0 = floorEnd + 0.25, z1 = CK.bulkheadZ - 0.12, low = HEADY < TOP - LIN - 0.02;
    if (low) {
      // The headliner: a flat panel across the cabin that follows the hull, with a light cove along each edge.
      const hw = (z) => Math.min(halfW(z, HEADY), halfW(z, HEADY + 0.03)) - LIN + 0.01;
      run(floorEnd + 0.02, CK.bulkheadZ - 0.02, (z) => [-1, -0.33, 0.33, 1].map((f) => [f * hw(z), HEADY]), "fabric", { tint: "#f4f1ea" });
      for (const s of [-1, 1]) lamp2(floorEnd + 0.04, CK.bulkheadZ - 0.04, (z) => [[s * (hw(z) - 0.1), HEADY - 0.004], [s * (hw(z) - 0.13), HEADY - 0.004]]);
    }
    // A rail along each side, over the seats: vents, reading lights; light along both its edges.
    const half = wallAt(cabinMid, 1.2), a = clamp(SX - SW / 2 - 0.02, 0.24, 0.52), b = Math.min(a + (LK.ceiling === "wings" ? 0.24 : 0.26), half - 0.12), d = 0.03;
    const uA = (z) => Math.min(roofY(z, a), roofY(z, (a + b) / 2)) - d, uB = (z) => roofY(z, b) - d, under = (z, x) => lerp(uA(z), uB(z), (x - a) / (b - a)), sectR = (s) => (z) => [[s * a, roofY(z, a) + 0.002], [s * (a + 0.012), under(z, a)], [s * b, under(z, b)], [s * (b + 0.012), roofY(z, b + 0.012) + 0.002]];
    const ends = [z0, ...(CB.walls ?? []).map((q) => q.z).filter((z) => z > z0 + 0.3 && z < z1 - 0.3).sort((p, q) => p - q), z1];
    // (At the entry door it stops on both sides of the opening, with closed ends: the door's posts swing through there.)
    const stretches = [], dz0 = D.z0 - 0.05, dz1 = D.z1 + 0.05;
    for (let k = 0; k + 1 < ends.length; k++) for (const s of [-1, 1]) {
      const p = ends[k] + (k ? 0.03 : 0), q = ends[k + 1] - (k + 2 < ends.length ? 0.03 : 0);
      if (s < 0 || dz1 <= p || dz0 >= q) { stretches.push([s, p, q]); continue; }
      for (const [e, f, z] of [[p, dz0, dz0], [dz1, q, dz1]]) if (f - e > 0.3) {
        stretches.push([s, e, f]);
        const [A, B, Cc, E] = sectR(s)(z).map(([x, y]) => V(x, y, z)), g = new THREE.BufferGeometry(), back = z === dz1, o = back ? [A, Cc, B, A, E, Cc] : [A, B, Cc, A, Cc, E];
        g.setAttribute("position", new THREE.Float32BufferAttribute(o.flatMap((v) => [v.x, v.y, v.z]), 3)); g.computeVertexNormals();
        if (g.attributes.normal.getZ(0) * (back ? -1 : 1) < 0) { const P = g.attributes.position.array; for (let i = 0; i < P.length; i += 9) for (let j = 3; j < 6; j++) [P[i + j], P[i + j + 3]] = [P[i + j + 3], P[i + j]]; g.computeVertexNormals(); }
        plain(g, LK.ceiling === "wings" ? "piano" : "rail");
      }
    }
    for (const [s, p, q] of stretches) {
      run(p, q, sectR(s), LK.ceiling === "wings" ? "piano" : "rail", LK.ceiling === "wings" ? GLOSS : {});
      if (LK.ceiling !== "wings") run(p, q, (z) => [[s * (a + 0.1), under(z, a + 0.1) - 0.0035], [s * (a + 0.175), under(z, a + 0.175) - 0.0035]], LK.ceiling === "tech" ? "piano" : "veneer", GLOSS);
      lamp2(p, q, (z) => [[s * (a - 0.004), roofY(z, a - 0.004) - 0.003], [s * (a - 0.024), roofY(z, a - 0.024) - 0.003]]);
      if (!low) lamp2(p, q, (z) => [[s * (b + 0.02), roofY(z, b + 0.02) - 0.004], [s * (b + 0.036), roofY(z, b + 0.036) - 0.004]]);
    }
    const spots = [...new Map(pax.map((p) => [`${Math.sign(p.x)}${p.z}`, p])).values(), ...lounge.map((p) => ({ x: p.x, z: p.z, aft: false }))];
    for (const p of spots) {
      // (Each sits square on the rail, which slopes with the hull.)
      const s = Math.sign(p.x), x = a + 0.137, dir = p.aft ? -1 : 1, n = LK.vents ?? 2, on = (z, d) => T(s * x, under(z, x), z).multiply(new THREE.Matrix4().makeRotationZ(s * Math.atan2(uB(z) - uA(z), b - a))).multiply(T(0, -d, 0));
      for (let k = 0; k < n; k++) { const z = p.z + dir * (0.1 + k * 0.085); if (z < z0 || z > z1 || (s > 0 && z > dz0 - 0.03 && z < dz1 + 0.03)) continue; plain(new THREE.CylinderGeometry(0.03, 0.026, 0.012, 16), "accent", on(z, 0.005)); plain(new THREE.CylinderGeometry(0.017, 0.013, 0.01, 12), "piano", on(z, 0.0085)); }
      const z = p.z + dir * (0.1 + n * 0.085); if (z > z0 && z < z1 && !(s > 0 && z > dz0 - 0.03 && z < dz1 + 0.03)) { plain(new THREE.CylinderGeometry(0.024, 0.02, 0.01, 14), "accent", on(z, 0.004)); lamp(new THREE.CylinderGeometry(0.015, 0.015, 0.004, 12), on(z, 0.0095)); }
    }
    if (LK.ceiling === "tech" || LK.ceiling === "wings") {
      // Embraer's upper panels: black glass down the middle, light along its edges.
      const w = LK.ceiling === "tech" ? 0.3 : 0, yc = (z) => roofY(z, 0.12) - 0.012;
      if (w) for (const row of CB.rows) { const p = row.z - 0.42, q = row.z + 0.42, zc = row.z; if (q > z1) continue; const y = Math.min(yc(p), yc(q)); inPut(soft(w, 0.02, q - p, { r: 0.008, face: "y", n: [1, 1] }).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI)), WHITE, (t, c, n) => (n.y < -0.55 ? t.map((v) => inPlace(IN, IN.tech, 0.5 + v.x / w, 0.5 - v.z / (q - p))) : plainIn("piano")()), T(0, y, zc), GLOSS); for (const s of [-1, 1]) lamp(box(0.008, 0.006, q - p - 0.04, 0, 0, 0), T(s * (w / 2 + 0.006), y + 0.002, zc), LK.glow); }
      else lamp2(z0, z1, (z) => [[-0.05, roofY(z, 0.05) - 0.01], [0.05, roofY(z, 0.05) - 0.01]], "#ffffff");
    }
  }

  // ------------------------------------------------------------ galley, across from the door
  {
    // One built-in unit (owner's photo, 26 Dec 2026: "Almost like they are floating": it was three loose boxes against
    // a curved wall): two side panels from the floor to the ceiling, cut to the wall's curve; between them a recessed
    // plinth, the drawers, a worktop with a lit niche over it, and cupboards that run up into the ceiling.
    // (Never narrower than 28 cm: the HondaJet's, held back from the co-pilot's seat, was left with 5, two panels side by
    // side with the coffee pot and a cup balanced on their edges; owner's photo, 2 Jan 2027.)
    const nearCrew = CB.galleyZ > CK.panelZ - 3, g1 = nearCrew ? Math.min(CB.galleyZ + 0.315, CK.panelZ - 1.3) : CB.galleyZ + 0.315, low = roofY(CB.galleyZ, 0.36) - LEDGE < 1.42, g0 = Math.min(CB.galleyZ - (low ? 0.3 : 0.335), g1 - 0.28), gz = (g0 + g1) / 2, GL = g1 - g0, side = 0.024;
    const ends = [g0 + side / 2, gz, g1 - side / 2], wl = Math.min(...ends.map((z) => wallAt(z)), ...ends.map((z) => wallAt(z, 0))), gw = Math.min(0.34, wl - aisleHalf - 0.03), gx = -(wl - gw / 2 - 0.02), front = -(gx + gw / 2);
    // (How far out the wall is, at a height over the ledge; where the ceiling comes in to `x`.)
    const topAt = (zs, x) => { let y = 1; while (y < 2.4 && zs.every((z) => LEDGE + y < roofY(z, x) - 0.004 && wallAt(z, y) > x + 0.004)) y += 0.01; return y; };
    const y0 = 1.22, ow = Math.min(...ends.map((z) => wallAt(z, y0))), upFront = Math.max(front + 0.05, aisleHalf + 0.06, 0.36), upper1 = topAt(ends, upFront) - y0 > 0.2 && ow - upFront > 0.08;
    /** The outline, x and height, of a panel from the front line to the wall and up to the ceiling. */
    const outline = (zs, from, to, face) => {
      const back = [], N = 16;
      for (let q = 0; q <= N; q++) { const y = from + ((to - from) * q) / N; back.push([Math.max(face(y) + 0.002, Math.min(...zs.map((z) => wallAt(z, y))) - 0.003), y]); }
      const f = [...Array(N + 1)].map((_, q) => { const y = to - ((to - from) * q) / N; return [face(y), y]; });
      return [...back, ...f];
    };
    const slab = (pts, za, zb, skin, mat = GLOSS) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(-x, LEDGE + y))), { depth: zb - za, bevelEnabled: false }); inPut(g, WHITE, skin, T(0, 0, za), mat); };
    const veneer = plainIn("veneer"), high = upper1 ? topAt(ends, upFront) : y0;
    // (The side panels: as deep as the worktop below, drawn in to the cupboards' front above it.)
    const cheek = (y) => (y < 0.9 ? front - 0.012 : upFront - 0.012 - (upFront - front) * (1 - Math.min(1, (y - 0.9) / 0.2)));
    for (const z of [g0, g1 - side]) { const t = upper1 ? topAt([z, z + side], upFront - 0.012) : 0.875; slab(outline([z, z + side], 0, t, cheek), z, z + side, veneer); }
    const in0 = g0 + side, in1 = g1 - side, IL = in1 - in0;
    slab(outline(ends, 0, 0.075, () => front + 0.05), in0, in1, plainIn("piano"), GLOSS);
    const art = (from, to, v0, v1) => (q, c, n) => (n.z > 0.55 ? q.map((p) => inPlace(IN, IN.galley, p.x / IL + 0.5, v0 + (v1 - v0) * (0.5 - p.y / (to - from)))) : veneer());
    slab(outline(ends, 0.07, 0.84, () => front + 0.02), in0, in1, veneer);
    inPut(new THREE.BoxGeometry(IL, 0.765, 0.02), WHITE, art(0.075, 0.84, 0.42, 1), at(-(front + 0.01), LEDGE + 0.4575, gz, 0, Math.PI / 2), GLOSS);
    slab(outline(ends, 0.84, 0.87, () => front - 0.02), in0, in1, (q, c, n) => (n.y > 0.55 ? q.map((v) => inPlace(IN, IN.stone, (v.z - 0) / IL, (v.x + wl) / 0.7)) : q.map(() => inPlace(IN, IN.stone, 0.5, 0.5))));
    // A stone back wall with light over it.
    run(in0, in1, (z) => [0.865, 0.98, 1.1, y0 + 0.01].map((y) => [-(wallAt(z, y) - 0.016), LEDGE + y]), (q) => q.map((v) => inPlace(IN, IN.stone, (v.z - gz) / IL + 0.5, 0.5 - (v.y - LEDGE - 1.045) / 0.4)), GLOSS);
    if (upper1) {
      slab(outline(ends, y0, high, () => upFront + 0.02), in0, in1, veneer);
      inPut(new THREE.BoxGeometry(IL, high - y0, 0.02), WHITE, art(y0, high, 0, 0.42), at(-(upFront + 0.01), LEDGE + (y0 + high) / 2, gz, 0, Math.PI / 2), GLOSS);
      lamp(box((ow - upFront) * 0.4, 0.008, IL - 0.08, 0, 0, 0), at(-(ow + upFront) / 2, LEDGE + y0 - 0.004, gz), "#fff0d0");
    }
    // A tap over the sink, a coffee pot, cups and two flutes.
    const yT = LEDGE + 0.87, back = gx - gw * 0.32; const slim = IL < 0.3;
    if (!slim) { plain(cylinderBetween(V(back, yT, gz + GL * 0.05), V(back, yT + 0.2, gz + GL * 0.05), 0.008, 8), "accent"); plain(cylinderBetween(V(back, yT + 0.196, gz + GL * 0.05), V(back + 0.11, yT + 0.18, gz + GL * 0.05), 0.007, 8), "accent"); }
    add("body", part(new THREE.CylinderGeometry(0.045, 0.055, 0.17, 14).applyMatrix4(T(slim ? gx - 0.07 : gx - 0.02, yT + 0.085, slim ? gz : gz - GL * 0.27)), MAT.metal, C("#d5d8dc"), INSIDE));
    if (slim) cupSet(gx + 0.075, yT, gz); // (no room for a sink: the pot, a cup in front of it)
    else { cupSet(gx + 0.02, yT, gz + GL * 0.2); glassOf(gx, yT, gz + GL * 0.36, true); glassOf(gx - 0.07, yT, gz + GL * 0.33, true); }
  }
  return { SX, SW, TUCK, freeHalf, freeAt, pax, lounge, wallAt, zones };
}
