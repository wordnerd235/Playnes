// Offline "cartoon world" on Cesium: the engine-free data (cartoonData.ts) plus the Cesium
// terrain and imagery providers that draw it.

import {
  CustomHeightmapTerrainProvider,
  GeographicTilingScheme,
  Rectangle,
  UrlTemplateImageryProvider,
  Math as CMath,
  type Request,
} from "cesium";
import { CartoonDataCore, loadCartoonParts } from "./cartoonData.ts";

export { LAND, type WorldMeta } from "./cartoonData.ts";

export class CartoonData extends CartoonDataCore {
  static override async load(base = "./world/"): Promise<CartoonData> {
    const p = await loadCartoonParts(base);
    return new CartoonData(p.meta, p.dem, p.land);
  }

  terrainProvider(): CustomHeightmapTerrainProvider {
    const tiling = new GeographicTilingScheme();
    const size = 32;
    return new CustomHeightmapTerrainProvider({
      width: size,
      height: size,
      tilingScheme: tiling,
      callback: (x: number, y: number, level: number) => {
        const r = tiling.tileXYToRectangle(x, y, level);
        const out = new Float32Array(size * size);
        const west = CMath.toDegrees(r.west);
        const east = CMath.toDegrees(r.east);
        const north = CMath.toDegrees(r.north);
        const south = CMath.toDegrees(r.south);
        const b = this.meta.bounds;
        if (
          east < b.west ||
          west > b.east ||
          north < b.south ||
          south > b.north
        )
          return out;
        for (let j = 0; j < size; j++) {
          const lat = north + ((south - north) * j) / (size - 1);
          for (let i = 0; i < size; i++) {
            const lon = west + ((east - west) * i) / (size - 1);
            out[j * size + i] = this.height(lat, lon);
          }
        }
        return out;
      },
    });
  }

  imageryProvider(base = "./world/"): UrlTemplateImageryProvider {
    const m = this.meta;
    const [zMin] = m.baseZoom;
    const available = (x: number, y: number, z: number) =>
      this.tileAvailable(x, y, z);
    class CartoonImagery extends UrlTemplateImageryProvider {
      override requestImage(
        x: number,
        y: number,
        level: number,
        request?: Request,
      ) {
        if (!available(x, y, level))
          return Promise.reject(new Error("no tile"));
        return super.requestImage(x, y, level, request);
      }
    }
    const provider = new CartoonImagery({
      url: `${base}tiles/{z}/{x}/{y}.webp`,
      rectangle: Rectangle.fromDegrees(
        m.bounds.west,
        m.bounds.south,
        m.bounds.east,
        m.bounds.north,
      ),
      minimumLevel: zMin,
      maximumLevel: 15,
      credit: `${m.attribution} Airport buildings: © OpenStreetMap contributors, via Overture Maps.`,
    });
    provider.errorEvent.addEventListener(() => {
      /* missing detail tiles fall back to the coarser ones */
    });
    return provider;
  }
}
