// Test3's version of src/avatar/actor.ts (which this replaces in that build): the same, for the new
// pilot, one skinned body with more joints.
//
// Your avatar as a model in the 3D world: loaded once from its glTF (cached, see glbCache.ts), then
// posed (joint turns from pose.ts) and placed by a model matrix. Used for walking around and
// for sitting in a seat (the pilot's seat while you fly).

import { Cartesian3, Matrix3, Matrix4 } from "cesium";
import type { EngineModel, EngineNode } from "../engine/types.ts";
import type { World } from "../world/world.ts";
import type { AvatarLook } from "../avatar/look.ts";
import { bodySize } from "../avatar/look.ts";
import { avatarGlbCached } from "./glbCache.ts";
import { ALL_JOINTS, JOINTS, spread, type AnyJoint } from "./rig.ts";
import type { Pose } from "../avatar/pose.ts";

export class AvatarActor {
  model: EngineModel | null = null;
  readonly scale: number;
  private nodes: Partial<Record<AnyJoint, EngineNode>> = {};
  private originals: Partial<Record<AnyJoint, Matrix4>> = {};
  private destroyed = false;
  private ready = false;
  private pending: Pose | null = null;
  private last: Pose | null = null;
  private head = true;
  private headPart: EngineNode | null = null;

  constructor(private world: World, private look: AvatarLook) {
    this.scale = bodySize(look.build).scale;
  }

  async load(): Promise<void> {
    const glb = await avatarGlbCached(this.look);
    if (this.destroyed) return;
    const url = URL.createObjectURL(new Blob([glb as BlobPart], { type: "model/gltf-binary" }));
    let model: EngineModel;
    try {
      model = await this.world.engine.loadModel(url, { ignoreForGround: true });
    } finally {
      // (The engine has fetched it by the time the model exists; the data lives on in the model.)
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    if (this.destroyed) {
      model.destroy();
      return;
    }
    this.model = model;
    model.onReady(() => {
      for (const j of ALL_JOINTS) {
        const n = model.getNode(j);
        if (!n) continue;
        this.nodes[j] = n;
        this.originals[j] = Matrix4.clone(n.originalMatrix);
      }
      this.headPart = model.getNode("pilotHead") ?? null;
      this.ready = true;
      if (this.pending) this.setPose(this.pending);
    });
  }

  get loaded(): boolean {
    return this.ready;
  }

  set show(v: boolean) {
    if (this.model) this.model.show = v;
  }

  get show(): boolean {
    return !!this.model?.show;
  }

  /** Hide the head, hair and hat (first person: the camera is inside them). */
  set headShown(v: boolean) {
    if (v === this.head) return;
    this.head = v;
    if (this.last) this.setPose(this.last);
  }

  /** (The kit's pilot is made at medium size, so the chosen size goes on here; src/avatar/build.ts
   *  builds the plain avatar at its own size.) */
  setMatrix(m: Matrix4): void {
    if (this.model) this.model.modelMatrix = this.scale === 1 ? m : Matrix4.multiplyByUniformScale(m, this.scale, new Matrix4());
  }

  setPose(p: Pose): void {
    if (!this.ready) {
      this.pending = p;
      return;
    }
    this.last = p;
    if (this.headPart) this.headPart.show = this.head;
    const turns = spread(p.turns, p.feet, p.hands, p.twist);
    for (const j of ALL_JOINTS) {
      const node = this.nodes[j], orig = this.originals[j];
      if (!node || !orig) continue;
      const t = turns[j];
      const r = Matrix3.multiply(Matrix3.fromRotationZ(t[1]), Matrix3.fromRotationX(t[0]), new Matrix3());
      if (t[2]) Matrix3.multiply(r, Matrix3.fromRotationY(t[2]), r); // (a wrist, an upper arm, the head)
      let m = Matrix4.multiply(orig, Matrix4.fromRotation(r), new Matrix4());
      if (j === "hips" && p.drop) m = Matrix4.multiply(Matrix4.fromTranslation(new Cartesian3(0, -p.drop, 0)), m, new Matrix4());
      // (The collar closes over the neck.)
      if ((j === "head" || j === "neck") && !this.head) m = Matrix4.multiplyByUniformScale(m, 1e-3, m);
      node.matrix = m;
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (!this.model) return;
    this.model.destroy();
    this.model = null;
  }
}

/** Height of the hip joint above the feet, standing (metres, for this avatar). */
export function hipHeight(scale: number): number {
  return JOINTS.hips[1] * scale;
}
