// Perf overlay for Test2: frame rate, the slow frames that make it feel choppy (hitches over
// 50 ms), and where each frame's time goes (physics, map tiles, drawing). Also measures
// windows of frames for the speed test.

interface FrameInfo {
  depth: string;
  pr: number;
  warmMs: number;
  skyMs: number;
  physMs: number;
  tilesMs: number;
  drawMs: number;
  tiles: { drawn: number; mb: number; cacheMB: number; downloading: number; parsing: number } | null;
  terrain: { drawn: number; built: number; textures: number; buildMs: number } | null;
  scale: number;
  calls: number;
  tris: number;
  gpuMB: number;
}

export class PerfOverlay {
  private el: HTMLElement;
  private frames: number[] = [];
  private cpu: number[] = [];
  private win: { frames: number[]; cpu: number[] } | null = null;
  private lastDraw = 0;
  private hitches = 0;
  private info: FrameInfo | null = null;
  private avg = { phys: 0, tiles: 0, draw: 0 };

  constructor(parent: HTMLElement, shown: boolean) {
    this.el = document.createElement("div");
    this.el.className = "t2-perf";
    this.el.hidden = !shown;
    parent.append(this.el);
  }

  frame(dtMs: number, cpuMs: number, info: FrameInfo): void {
    this.frames.push(dtMs);
    this.cpu.push(cpuMs);
    if (this.frames.length > 120) {
      this.frames.shift();
      this.cpu.shift();
    }
    if (dtMs > 50) this.hitches++;
    if (this.win) {
      this.win.frames.push(dtMs);
      this.win.cpu.push(cpuMs);
    }
    const a = 0.05;
    this.avg.phys += (info.physMs - this.avg.phys) * a;
    this.avg.tiles += (info.tilesMs - this.avg.tiles) * a;
    this.avg.draw += (info.drawMs - this.avg.draw) * a;
    this.info = info;
    const now = performance.now();
    if (!this.el.hidden && now - this.lastDraw > 500) {
      this.lastDraw = now;
      this.draw();
    }
  }

  private draw(): void {
    const f = this.frames.slice().sort((x, y) => x - y);
    const avg = f.reduce((x, y) => x + y, 0) / Math.max(1, f.length);
    const p95 = f[Math.floor(f.length * 0.95)] ?? 0;
    const i = this.info!;
    const t = i.tiles ? `tiles ${i.tiles.drawn} drawn · ${i.tiles.mb}/${i.tiles.cacheMB} MB · loading ${i.tiles.downloading}+${i.tiles.parsing}` : i.terrain ? `ground ${i.terrain.drawn} drawn / ${i.terrain.built} built · ${i.terrain.textures} pictures` : "";
    this.el.textContent = [
      `three.js · ${(1000 / avg).toFixed(0)} fps · low ${(1000 / Math.max(1, p95)).toFixed(0)} · hitches ${this.hitches}`,
      `depth ${i.depth} · res ${i.pr.toFixed(2)}x · detail ${i.scale.toFixed(2)}`,
      `ms: physics ${this.avg.phys.toFixed(1)} · map ${this.avg.tiles.toFixed(1)} · draw ${this.avg.draw.toFixed(1)}`,
      t,
      `${i.calls} draws · ${Math.round(i.tris / 1000)}k triangles`,
      `start-up: shaders ${i.warmMs.toFixed(0)} ms · sky ${i.skyMs.toFixed(0)} ms`,
    ].join("\n");
  }

  snapshot(): { fps: number; low: number; hitches: number } {
    const f = this.frames.slice().sort((x, y) => x - y);
    const avg = f.reduce((x, y) => x + y, 0) / Math.max(1, f.length);
    return { fps: 1000 / avg, low: 1000 / Math.max(1, f[Math.floor(f.length * 0.95)] ?? 0), hitches: this.hitches };
  }

  startWindow(): void {
    this.win = { frames: [], cpu: [] };
  }

  endWindow(): { fps: number; low: number; hitches: number; frameMs: number; cpuMs: number } {
    const w = this.win ?? { frames: [], cpu: [] };
    this.win = null;
    const f = w.frames.filter((x) => x < 1000).sort((a, b) => a - b);
    const c = w.cpu.slice().sort((a, b) => a - b);
    const avg = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
    const p95 = f.length ? f[Math.floor(f.length * 0.95)] : 0;
    return {
      fps: avg ? 1000 / avg : 0,
      low: p95 ? 1000 / p95 : 0,
      hitches: f.filter((x) => x > 50).length,
      frameMs: avg,
      cpuMs: c.length ? c[Math.floor(c.length / 2)] : 0,
    };
  }
}
