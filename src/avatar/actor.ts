// Your avatar as a Cesium model: loaded once from its glTF (cached, see glbCache.ts), then
// posed (joint turns from pose.ts) and placed by a model matrix. Used for walking around and
// for sitting in a seat (the pilot's seat while you fly).

import { Cartesian3, Matrix3, Matrix4, Model, type ModelNode } from "cesium";
import type { World } from "../world/world.ts";
import type { AvatarLook } from "./look.ts";
import { bodySize } from "./look.ts";
import { avatarGlbCached } from "./glbCache.ts";
import { JOINT_NAMES, JOINTS, type JointName } from "./rig.ts";
import type { Pose } from "./pose.ts";

export class AvatarActor {
  model: Model | null = null;
  readonly scale: number;
  private nodes: Partial<Record<JointName, ModelNode>> = {};
  private originals: Partial<Record<JointName, Matrix4>> = {};
  private destroyed = false;
  private ready = false;
  private pending: Pose | null = null;

  constructor(private world: World, private look: AvatarLook) {
    this.scale = bodySize(look.build).scale;
  }

  async load(): Promise<void> {
    const glb = await avatarGlbCached(this.look);
    if (this.destroyed) return;
    const url = URL.createObjectURL(new Blob([glb as BlobPart], { type: "model/gltf-binary" }));
    let model: Model;
    try {
      model = await Model.fromGltfAsync({ url });
    } finally {
      // (Cesium has fetched it by the time the model exists; the data lives on in the model.)
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    if (this.destroyed) {
      model.destroy();
      return;
    }
    this.model = model;
    this.world.widget.scene.primitives.add(model);
    this.world.exclude.push(model);
    model.readyEvent.addEventListener(() => {
      for (const j of JOINT_NAMES) {
        const n = model.getNode(j);
        if (!n) continue;
        this.nodes[j] = n;
        this.originals[j] = Matrix4.clone(n.originalMatrix);
      }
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

  /** Hide the head (first person: the camera is inside it). */
  set headShown(v: boolean) {
    const h = this.nodes.head;
    if (h) h.show = v;
  }

  setMatrix(m: Matrix4): void {
    if (this.model) this.model.modelMatrix = m;
  }

  setPose(p: Pose): void {
    if (!this.ready) {
      this.pending = p;
      return;
    }
    for (const j of JOINT_NAMES) {
      const node = this.nodes[j], orig = this.originals[j];
      if (!node || !orig) continue;
      const t = p.turns[j] ?? [0, 0];
      const r = Matrix3.multiply(Matrix3.fromRotationZ(t[1]), Matrix3.fromRotationX(t[0]), new Matrix3());
      let m = Matrix4.multiply(orig, Matrix4.fromRotation(r), new Matrix4());
      if (j === "hips" && p.drop) m = Matrix4.multiply(Matrix4.fromTranslation(new Cartesian3(0, -p.drop, 0)), m, new Matrix4());
      node.matrix = m;
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (!this.model) return;
    const i = this.world.exclude.indexOf(this.model);
    if (i >= 0) this.world.exclude.splice(i, 1);
    this.world.widget.scene.primitives.remove(this.model);
    this.model = null;
  }
}

/** Height of the hip joint above the feet, standing (metres, for this avatar). */
export function hipHeight(scale: number): number {
  return JOINTS.hips[1] * scale;
}
