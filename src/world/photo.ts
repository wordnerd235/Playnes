// The photo map patches on Cesium: their aerial photos as imagery layers and their buildings
// and bridges as 3D Tiles. The data itself (heights, trees, tall buildings) is in photoData.ts,
// shared with the three.js engine.

import { Cesium3DTileset, Credit, Rectangle, UrlTemplateImageryProvider, WebMercatorTilingScheme, type Request } from "cesium";
import type { PhotoPatches } from "./photoData.ts";

export { PHOTO_BASE, PhotoPatches } from "./photoData.ts";

export function photoImageryProviders(photo: PhotoPatches): UrlTemplateImageryProvider[] {
  return photo.patches.map((p) => {
    const ranges = p.info.tiles;
    const zMin = Math.min(...ranges.map((r) => r[0]));
    const zMax = Math.max(...ranges.map((r) => r[0]));
    const available = (x: number, y: number, z: number) => ranges.some(([rz, x0, x1, y0, y1]) => rz === z && x >= x0 && x <= x1 && y >= y0 && y <= y1);
    class PatchImagery extends UrlTemplateImageryProvider {
      override requestImage(x: number, y: number, level: number, request?: Request) {
        if (!available(x, y, level)) return Promise.reject(new Error("no tile"));
        return super.requestImage(x, y, level, request);
      }
    }
    const [w, s, e, n] = p.box;
    const provider = new PatchImagery({
      url: `${photo.base}${p.code}/img/{z}/{x}/{y}.webp`,
      tilingScheme: new WebMercatorTilingScheme(),
      tileWidth: 512,
      tileHeight: 512,
      rectangle: Rectangle.fromDegrees(w, s, e, n),
      minimumLevel: zMin,
      maximumLevel: zMax,
      hasAlphaChannel: true,
      credit: new Credit(photo.attribution),
    });
    provider.errorEvent.addEventListener(() => {
      /* tiles that aren't there fall back to the coarser ones */
    });
    return provider;
  });
}

export async function photoBuildings(photo: PhotoPatches): Promise<Cesium3DTileset[]> {
  const out: Cesium3DTileset[] = [];
  for (const url of photo.tilesetUrls()) {
    try {
      out.push(await Cesium3DTileset.fromUrl(url, { maximumScreenSpaceError: 16 }));
    } catch (err) {
      console.warn("photo map buildings failed", err);
    }
  }
  return out;
}
