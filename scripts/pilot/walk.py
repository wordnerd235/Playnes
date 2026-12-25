"""Does the pilot poke through anything while walking about?
    node scripts/pilot/pose.mjs <folder> walk [ids] && MODELS=<unpainted builds> python3 scripts/pilot/walk.py <folder> <id>
Sums up check.py's test over the whole walk: for each stretch, which part went through what, how
often, and how big the worst cut was (cm across)."""
import json, os, sys
import numpy as np
from check import playne
D, ID = sys.argv[1:3]; ALL = [l for l in json.load(open(D + "/list.json")) if l["id"] == ID]; sums = {}; n = {}
cab, tag = playne(ID, ALL[0].get("open")); SOFT = ("leather", "fabric", "cloth", "belt", "seat", "cushion", "web")
for l in ALL:
    q = np.fromfile(f"{D}/{l['file']}.v", "<f4").reshape(-1, 3).astype(float); t = np.fromfile(f"{D}/{l['file']}.i", "<u2").reshape(-1, 3); who = np.array(l["joints"])[np.fromfile(f"{D}/{l['file']}.w", "u1")]
    e = np.sort(np.concatenate([t[::3, [0, 1]], t[1::3, [1, 2]], t[2::3, [2, 0]]]), 1); d = q[e[:, 1]] - q[e[:, 0]]; L = np.linalg.norm(d, axis=1); k = L > 1e-7; e, d, L = e[k], d[k], L[k]
    loc, ri, ti = cab.ray.intersects_location(q[e[:, 0]], d / L[:, None], multiple_hits=False); h = np.linalg.norm(loc - q[e[ri, 0]], axis=1) < L[ri]; bad = {}; low = {f: q[who == f][:, 1].min() for f in ("footL", "footR")}
    kind = l["seat"] if os.environ.get("EACH") else " ".join(w for w in l["seat"].split() if not w.isdigit()); n[kind] = n.get(kind, 0) + 1
    hands = {s: q[who == 'hand' + s] for s in 'LR'}
    for p, r, f in zip(loc[h], ri[h], ti[h]):
        # (A hand on a rail is holding it; so is the cuff, within 7 cm of it.)
        part = str(who[e[r, 0]])
        if tag[f].startswith('doorRail') and (part.startswith('hand') or part.startswith('fore') and np.linalg.norm(hands[part[-1]] - p, axis=1).min() < .07): continue
        bad.setdefault((who[e[r, 0]], tag[f]), []).append(p)
    for (part, what), pts in bad.items():
        pts = np.array(pts); w = what.lower(); size = np.sort(np.ptp(pts, axis=0))[1] * 100 if len(pts) > 1 else 0; sit = "seat" in kind and "aisle" not in kind
        if part.startswith("foot") and np.ptp(pts[:, 1]) < .05 and pts[:, 1].max() < l["at"][1] + .06: continue   # soles on the floor
        if part.startswith("foot") and pts[:, 1].max() < low[part] + .045: continue   # soles on a step or sill
        if sit and any(s in w for s in SOFT) and part not in ("head", "neck"): continue    # onto the cushion
        if size < float(os.environ.get("MIN", 1.5)): continue
        s = sums.setdefault((kind, part, what), dict(n=0, size=0, at=None)); s["n"] += 1
        if size > s["size"]: s.update(size=size, at=(l["file"], l["who"], l["at"], l["yaw"], l["duck"], pts.mean(0).round(2).tolist()))
print(f"== {ID}: {len(ALL)} moments")
for (kind, part, what), s in sorted(sums.items(), key=lambda x: (x[0][0], -x[1]["n"] * x[1]["size"])): print(f"  {kind} | {part} > {what} | {s['n']}/{n[kind]} | {s['size']:.0f} cm | {s['at']}")
