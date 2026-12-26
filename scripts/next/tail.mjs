/**
 * A rudder or elevator whose two ends run with the airflow, as real ones' do. (Cut square to a swept hinge, its corners
 * stood out above and below, the paint's stripes bent on them, and a wedge of sky showed under the rudder: owner, 26 Dec 2026.)
 * a, b: the hinge's two ends; chordA, chordB: how far back it reaches there, straight behind; thick: its thickness at a.
 */
export const tailMaker = ({ THREE, V, lerp, loft, smooth }) => (a, b, chordA, chordB, thick) => {
  const h = b.clone().sub(a), len = h.length();
  h.normalize();
  const zAxis = V(0, 0, 1).sub(h.clone().multiplyScalar(h.z)).normalize(), yAxis = zAxis.clone().cross(h).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(h, yAxis, zAxis));
  const rings = [0, 1].map((t) => {
    const ch = lerp(chordA, chordB, t), th = thick * lerp(1, chordB / chordA, t), x = t * len, ex = x - ch * h.z, ez = -ch * zAxis.z;
    return [V(x, th / 2, 0), V(ex, th * 0.1, ez), V(ex, -th * 0.1, ez), V(x, -th / 2, 0), V(x, 0, th * 0.35)];
  });
  return { geo: smooth(loft(rings)), translation: [a.x, a.y, a.z], rotation: [q.x, q.y, q.z, q.w] };
};
