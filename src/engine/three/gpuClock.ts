// How long the graphics chip itself takes for a frame, for the performance numbers (computers with Chrome or Edge can
// tell). Owner's laptop, 28 Dec 2026: 49 frames a second with the game's own code at 11 ms of each 20, so it
// was the chip, but that had to be guessed. Measures only while the numbers are on the screen.

const TIME_ELAPSED = 0x88bf, DISJOINT = 0x8fbb;

export class GpuClock {
  private readonly ext: object | null;
  private waiting: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private askedAt = -1e9;
  private avg = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }

  begin(now: number): void {
    if (!this.ext || now - this.askedAt > 3000 || this.waiting.length > 3) return;
    this.open = this.gl.createQuery();
    if (this.open) this.gl.beginQuery(TIME_ELAPSED, this.open);
  }

  end(): void {
    const gl = this.gl;
    if (this.open) {
      gl.endQuery(TIME_ELAPSED);
      this.waiting.push(this.open);
      this.open = null;
    }
    while (this.waiting.length && gl.getQueryParameter(this.waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.waiting.shift()!, ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
      if (gl.getParameter(DISJOINT) || !(ms > 0)) continue;
      this.avg = this.avg ? this.avg + (ms - this.avg) * 0.05 : ms;
    }
  }

  /** Milliseconds a frame, lately; null where it can't be told. */
  get ms(): number | null {
    this.askedAt = performance.now();
    return this.avg || null;
  }
}
