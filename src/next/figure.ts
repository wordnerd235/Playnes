// Test3: the pilot on the "My pilot" screen (needs three.js). Standing at ease, as a plain shape:
// the viewer measures it to fit the picture, and it never moves a joint.

import { BufferAttribute, Mesh, SkinnedMesh, Vector3, type BufferGeometry, type MeshStandardMaterial, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { bodySize, type AvatarLook } from "../avatar/look.ts";
import { standPose } from "../avatar/pose.ts";
import { avatarGlbCached } from "./glbCache.ts";
import { ALL_JOINTS, spread } from "./rig.ts";

export async function figureOf(look: AvatarLook): Promise<Object3D> {
  const glb = await avatarGlbCached(look);
  const { scene } = await new GLTFLoader().parseAsync(glb.slice().buffer, "");
  const turns = spread(standPose({ speed: 0, phase: 0, airborne: false }).turns);
  for (const j of ALL_JOINTS) scene.getObjectByName(j)?.rotation.set(turns[j][0], 0, turns[j][1], "ZXY");
  scene.updateMatrixWorld(true);
  const both: SkinnedMesh[] = []; // the body and the head: two halves of the same points
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && both.push(o as SkinnedMesh)));
  const skinned = both[0];
  if (!skinned) return scene;
  const g = (skinned.geometry as BufferGeometry).clone(), n = g.getAttribute("position").count, p = new Float32Array(n * 3), q = new Float32Array(n * 3);
  const src = skinned.geometry.getAttribute("position"), nor = skinned.geometry.getAttribute("normal"), v = new Vector3(), w = new Vector3();
  for (let i = 0; i < n; i++) {
    skinned.applyBoneTransform(i, v.fromBufferAttribute(src, i));
    // (a normal turns as the short step along it does)
    skinned.applyBoneTransform(i, w.fromBufferAttribute(src, i).addScaledVector(_n.fromBufferAttribute(nor, i), 0.01));
    v.toArray(p, i * 3);
    w.sub(v).normalize().toArray(q, i * 3);
  }
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("normal", new BufferAttribute(q, 3));
  g.setIndex(both.flatMap((m) => [...m.geometry.index!.array]));
  g.deleteAttribute("skinIndex");
  g.deleteAttribute("skinWeight");
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const mesh = new Mesh(g, skinned.material as MeshStandardMaterial);
  mesh.name = "pilotFigure";
  mesh.scale.setScalar(bodySize(look.build).scale);
  for (const m of both) m.geometry.dispose();
  skinned.skeleton.dispose();
  return mesh;
}
const _n = new Vector3();
