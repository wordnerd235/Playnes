// The engine layer (../types.ts) on Cesium: what the main game and the test copy draw with.

import {
  BillboardCollection,
  Cartesian2,
  Cartesian3,
  Color,
  ColorBlendMode,
  ColorGeometryInstanceAttribute,
  DistanceDisplayCondition,
  Ellipsoid,
  GeometryInstance,
  HeadingPitchRoll,
  LabelCollection,
  LabelStyle,
  Material,
  Model,
  NearFarScalar,
  PerInstanceColorAppearance,
  PointPrimitiveCollection,
  PolygonGeometry,
  PolygonHierarchy,
  PolylineCollection,
  Primitive,
  VerticalOrigin,
  type CesiumWidget,
  type Label,
  type PerspectiveFrustum,
  type Polyline,
} from "cesium";
import { CloudDeck } from "../../world/clouds.ts";
import type { BillboardSet, CloudLayer, Engine, Extrusion, ExtrusionSet, EngineCamera, EngineLabel, EngineModel, EngineNode, FlatShapes, GlowLine, LabelSet, ModelOptions, PointSet } from "../types.ts";

/**
 * Flat-shape shader: Cesium's flat-colour one, with the shape drawn a touch nearer the camera
 * than it really is: ~4 cm at chase-camera distance, ~5 m at 4 km, ~18 m at 15 km. Far-off
 * terrain is drawn with coarse, simplified shapes that can cut through a flat runway (and
 * Cesium's depth mode ignores ordinary polygon offset); this keeps the runway on top without
 * ever covering the playne's wheels close up. Paint is nudged slightly more than asphalt.
 */
function pulledVertexShader(pull: number): string {
  return `
in vec3 position3DHigh;
in vec3 position3DLow;
in vec4 color;
in float batchId;
out vec4 v_color;
void main()
{
    vec4 p = czm_computePosition();
    v_color = color;
    vec4 eye = czm_modelViewRelativeToEye * p;
    float d = length(eye.xyz);
    eye.xyz -= eye.xyz / max(d, 0.001) * (d * ${(0.0012 * pull).toFixed(5)});
    gl_Position = czm_projection * eye;
}
`;
}

class CesiumModel implements EngineModel {
  constructor(
    private m: Model,
    private remove: () => void,
  ) {}
  get show(): boolean {
    return this.m.show;
  }
  set show(v: boolean) {
    this.m.show = v;
  }
  get modelMatrix() {
    return this.m.modelMatrix;
  }
  set modelMatrix(v) {
    this.m.modelMatrix = v;
  }
  get color(): Color | undefined {
    return this.m.color;
  }
  set color(v: Color | undefined) {
    this.m.color = v as Color;
  }
  onReady(cb: () => void): void {
    if (this.m.ready) cb();
    else this.m.readyEvent.addEventListener(cb);
  }
  getNode(name: string): EngineNode | undefined {
    try {
      return this.m.getNode(name) ?? undefined;
    } catch {
      return undefined;
    }
  }
  destroy(): void {
    this.remove();
  }
}

export class CesiumEngine implements Engine {
  readonly kind = "cesium" as const;
  readonly camera: EngineCamera;

  /** `exclude`: the world's list of objects its ground readings skip. */
  constructor(
    private widget: CesiumWidget,
    private exclude: object[],
  ) {
    const scene = widget.scene;
    const frustum = () => scene.camera.frustum as PerspectiveFrustum;
    this.camera = {
      setView(eye, dir, up) {
        scene.camera.setView({ destination: eye, orientation: { direction: dir, up } });
      },
      setViewHpr(eye, heading, pitch, roll) {
        scene.camera.setView({ destination: eye, orientation: new HeadingPitchRoll(heading, pitch, roll) });
      },
      get fov() {
        return frustum().fov ?? 60 * (Math.PI / 180);
      },
      set fov(v: number) {
        const f = frustum();
        if (f.fov !== undefined && Math.abs(f.fov - v) > 1e-6) f.fov = v;
      },
      get near() {
        return frustum().near ?? 0.1;
      },
      set near(v: number) {
        const f = frustum();
        if (f.near !== undefined && f.near !== v) f.near = v;
      },
      get position() {
        return scene.camera.positionWC;
      },
      toScreen(p) {
        const c = scene.cartesianToCanvasCoordinates(p);
        return c ? { x: c.x, y: c.y } : undefined;
      },
    };
  }

  async loadModel(url: string, o: ModelOptions = {}): Promise<EngineModel> {
    const model = await Model.fromGltfAsync({
      url,
      minimumPixelSize: o.minimumPixelSize,
      maximumScale: o.maximumScale,
      color: o.color,
      ...(o.colorMix !== undefined ? { colorBlendMode: ColorBlendMode.MIX, colorBlendAmount: o.colorMix } : {}),
    });
    const scene = this.widget.scene;
    scene.primitives.add(model);
    if (o.ignoreForGround) this.exclude.push(model);
    return new CesiumModel(model, () => {
      const i = this.exclude.indexOf(model);
      if (i >= 0) this.exclude.splice(i, 1);
      if (!scene.isDestroyed()) scene.primitives.remove(model);
    });
  }

  points(): PointSet {
    const scene = this.widget.scene;
    const c = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
    return {
      get show() {
        return c.show;
      },
      set show(v: boolean) {
        c.show = v;
      },
      add: (o) => c.add(o),
      destroy: () => {
        if (!scene.isDestroyed()) scene.primitives.remove(c);
      },
    };
  }

  glowLine(color: Color, width: number): GlowLine {
    const scene = this.widget.scene;
    const lines = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
    let line: Polyline | null = null;
    return {
      setPositions(p) {
        if (!p || p.length < 2) {
          lines.removeAll();
          line = null;
          return;
        }
        if (!line) line = lines.add({ positions: p, width, material: Material.fromType(Material.PolylineGlowType, { color, glowPower: 0.22, taperPower: 1 }) });
        else line.positions = p;
      },
      destroy() {
        if (!scene.isDestroyed()) scene.primitives.remove(lines);
      },
    };
  }

  labels(): LabelSet {
    const scene = this.widget.scene;
    const c = new LabelCollection({ scene });
    scene.primitives.add(c);
    return {
      add: (o) =>
        c.add({
          position: o.position,
          text: o.text,
          font: o.font,
          fillColor: o.fill,
          outlineColor: o.outline,
          outlineWidth: o.outlineWidth,
          style: LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: VerticalOrigin.BOTTOM,
          pixelOffset: new Cartesian2(0, -o.liftPx),
          scaleByDistance: new NearFarScalar(200, o.scaleNear, 40000, o.scaleFar),
          distanceDisplayCondition: new DistanceDisplayCondition(0, o.maxDistance),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        }),
      remove: (l: EngineLabel) => {
        c.remove(l as Label);
      },
      destroy: () => {
        if (!scene.isDestroyed()) scene.primitives.remove(c);
      },
    };
  }

  flatShapes(parts: { positions: Cartesian3[]; color: Color }[], pull: number): FlatShapes {
    const scene = this.widget.scene;
    const prim = new Primitive({
      geometryInstances: parts.map(
        (p) =>
          new GeometryInstance({
            geometry: new PolygonGeometry({
              polygonHierarchy: new PolygonHierarchy(p.positions),
              perPositionHeight: true,
              vertexFormat: PerInstanceColorAppearance.FLAT_VERTEX_FORMAT,
            }),
            attributes: { color: ColorGeometryInstanceAttribute.fromColor(p.color) },
          }),
      ),
      appearance: new PerInstanceColorAppearance({ flat: true, translucent: false, vertexShaderSource: pulledVertexShader(pull) }),
      shadows: 0,
    });
    scene.primitives.add(prim);
    return {
      get ready() {
        return prim.ready;
      },
      destroy() {
        if (!scene.isDestroyed()) scene.primitives.remove(prim);
      },
    };
  }

  billboards(): BillboardSet {
    const scene = this.widget.scene;
    const c = scene.primitives.add(new BillboardCollection({ scene })) as BillboardCollection;
    return {
      get show() {
        return c.show;
      },
      set show(v: boolean) {
        c.show = v;
      },
      add(o) {
        const shade = o.shade ?? 255;
        c.add({
          position: o.position,
          // Upright in the world, not on the screen: when the playne banks, they tilt with the horizon.
          alignedAxis: Ellipsoid.WGS84.geodeticSurfaceNormal(o.position, new Cartesian3()),
          image: o.image,
          width: o.width,
          height: o.height,
          sizeInMeters: true,
          verticalOrigin: o.bottom ? VerticalOrigin.BOTTOM : VerticalOrigin.CENTER,
          eyeOffset: o.towardEye ? new Cartesian3(0, 0, -o.towardEye) : Cartesian3.ZERO,
          color: shade === 255 ? Color.WHITE : Color.fromBytes(shade, shade, shade, 255),
          translucencyByDistance: o.fade ? new NearFarScalar(o.fade[0], 0, o.fade[1], 1) : undefined,
        });
      },
      removeAll() {
        c.removeAll();
      },
      destroy() {
        if (!scene.isDestroyed()) scene.primitives.remove(c);
      },
    };
  }

  extrusions(items: Extrusion[]): ExtrusionSet {
    const scene = this.widget.scene;
    const prim = new Primitive({
      geometryInstances: items.map(
        (b) =>
          new GeometryInstance({
            geometry: new PolygonGeometry({
              polygonHierarchy: new PolygonHierarchy(Cartesian3.fromDegreesArray(b.ring.flatMap((c) => [c.lon, c.lat]))),
              height: b.base,
              extrudedHeight: b.top,
              vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT,
            }),
            attributes: { color: ColorGeometryInstanceAttribute.fromColor(b.color) },
          }),
      ),
      appearance: new PerInstanceColorAppearance({ translucent: false, closed: true }),
      shadows: 0,
    });
    scene.primitives.add(prim);
    return {
      get show() {
        return prim.show;
      },
      set show(v: boolean) {
        prim.show = v;
      },
      destroy() {
        if (!scene.isDestroyed()) scene.primitives.remove(prim);
      },
    };
  }

  cloudLayer(): CloudLayer {
    return new CloudDeck(this.widget.scene);
  }

  onPreUpdate(cb: () => void): () => void {
    return this.widget.scene.preUpdate.addEventListener(cb);
  }

  onPostRender(cb: () => void): () => void {
    return this.widget.scene.postRender.addEventListener(cb);
  }

  drawingSize(): { width: number; height: number } {
    const gl = (this.widget.scene as unknown as { context: { drawingBufferWidth: number; drawingBufferHeight: number } }).context;
    return { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
  }

  get rendering(): boolean {
    return this.widget.useDefaultRenderLoop;
  }
  set rendering(v: boolean) {
    this.widget.useDefaultRenderLoop = v;
  }
}
