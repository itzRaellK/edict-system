// Adaptado diretamente do OrbRenderer do autor do Edict:
// https://github.com/itzRaellK/friday-voice-tutor/blob/main/src/renderer/src/orb/OrbRenderer.ts
// Preserva a esfera Fibonacci, os 1.400 nós, vizinhos e fios elásticos da referência.
export type NeuralState = 'idle' | 'attentive' | 'thinking' | 'acting' | 'success' | 'error';
type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';
type RGB = [number, number, number];
const N = 1400, NEIGHBORS = 3;
const STATES: OrbState[] = ['idle', 'listening', 'thinking', 'speaking'];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const layer = (z: number) => z < -.35 ? 0 : z < .35 ? 1 : 2;
const parseColor = (value: string): RGB => [0, 2, 4].map(i => parseInt(value.trim().replace('#', '').slice(i, i + 2), 16)) as RGB;
const mapped: Record<NeuralState, OrbState> = { idle: 'idle', attentive: 'listening', thinking: 'thinking', acting: 'speaking', success: 'idle', error: 'idle' };

let cached: ReturnType<typeof buildGeometry> | undefined;
function buildGeometry() {
  const bx = new Float32Array(N), by = new Float32Array(N), bz = new Float32Array(N), ph = new Float32Array(N);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * golden;
    bx[i] = Math.cos(a) * r; by[i] = y; bz[i] = Math.sin(a) * r; ph[i] = Math.random() * Math.PI * 2;
  }
  const seen = new Set<number>(), edges: number[] = [];
  for (let i = 0; i < N; i++) {
    const best: [number, number][] = [];
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const d = (bx[i] - bx[j]) ** 2 + (by[i] - by[j]) ** 2 + (bz[i] - bz[j]) ** 2;
      if (best.length < NEIGHBORS || d < best[NEIGHBORS - 1][0]) {
        best.push([d, j]); best.sort((p, q) => p[0] - q[0]); if (best.length > NEIGHBORS) best.pop();
      }
    }
    for (const [, j] of best) {
      const key = i < j ? i * N + j : j * N + i;
      if (!seen.has(key)) { seen.add(key); edges.push(i, j); }
    }
  }
  return { bx, by, bz, ph, edges: Int32Array.from(edges) };
}

export class ReferenceOrbRenderer {
  private ctx: CanvasRenderingContext2D;
  private geometry = cached ??= buildGeometry();
  private w: Record<OrbState, number> = { idle: 1, listening: 0, thinking: 0, speaking: 0 };
  private target: NeuralState = 'idle';
  private level = 0;
  private levelSource: () => number = () => 0;
  private colors = { orb: [255, 179, 71] as RGB, cool: [143, 216, 255] as RGB, hot: [255, 107, 61] as RGB, spark: [255, 244, 228] as RGB, success: [200, 221, 161] as RGB, error: [232, 125, 110] as RGB, dark: true };
  private sx = new Float32Array(N);
  private sy = new Float32Array(N);
  private sz = new Float32Array(N);
  private sparks: { e: number; p: number; v: number }[] = [];
  private rot = 0;
  private time = 0;
  private last = 0;
  private width = 0;
  private height = 0;
  private raf = 0;
  private stopped = false;
  private observer: ResizeObserver;
  private themeObserver: MutationObserver;

  constructor(private canvas: HTMLCanvasElement, private animated: boolean) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas indisponível.');
    this.ctx = context;
    this.observer = new ResizeObserver(this.resize); this.observer.observe(canvas);
    this.themeObserver = new MutationObserver(this.readColors);
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', this.restart);
    canvas.dataset.renderer = 'reference-orb';
    this.readColors(); this.resize();
  }
  setState(state: NeuralState) {
    this.target = state;
    if (!this.animated || document.hidden) {
      for (const s of STATES) this.w[s] = s === mapped[state] ? 1 : 0;
      this.draw(0);
    }
  }
  setLevelSource(source: () => number) { this.levelSource = source; }
  setAnimated(animated: boolean) { this.animated = animated; this.restart(); }
  destroy() {
    this.stopped = true; cancelAnimationFrame(this.raf);
    this.observer.disconnect(); this.themeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.restart);
  }
  private readColors = () => {
    const css = getComputedStyle(this.canvas);
    this.colors = {
      orb: parseColor(css.getPropertyValue('--neural-base')), cool: parseColor(css.getPropertyValue('--neural-focus')),
      hot: parseColor(css.getPropertyValue('--neural-think')), spark: parseColor(css.getPropertyValue('--neural-spark')),
      success: parseColor(css.getPropertyValue('--neural-success')), error: parseColor(css.getPropertyValue('--neural-error')),
      dark: document.documentElement.dataset.theme !== 'light',
    };
    this.draw(0);
  };
  private resize = () => {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1_800_000 / Math.max(1, r.width * r.height)));
    this.width = r.width; this.height = r.height;
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.restart();
  };
  private restart = () => {
    cancelAnimationFrame(this.raf); this.last = 0;
    if (this.stopped) return;
    this.draw(0);
    if (this.animated && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  };
  private frame = (now: number) => {
    if (this.stopped || !this.animated || document.hidden) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, .05) : 1 / 60;
    this.last = now; this.time += dt;
    const blend = 1 - Math.exp(-dt * 3);
    for (const s of STATES) this.w[s] += ((s === mapped[this.target] ? 1 : 0) - this.w[s]) * blend;
    const want = (this.w.speaking + this.w.listening) * this.levelSource();
    this.level += (want - this.level) * Math.min(1, dt * 12);
    this.rot += dt * (.12 + this.w.thinking * .5 + this.w.speaking * .08);
    this.draw(dt); this.raf = requestAnimationFrame(this.frame);
  };
  private draw(dt: number) {
    if (!this.width || !this.height || this.stopped) return;
    const { w, ctx, sx, sy, sz, colors, level, geometry, time: t } = this;
    const { bx, by, bz, ph, edges } = geometry, E = edges.length / 2;
    const cr = Math.cos(this.rot), sr = Math.sin(this.rot);
    const tilt = .32 + Math.sin(t * .21) * .08, ct = Math.cos(tilt), st = Math.sin(tilt);
    const W = this.width, H = this.height, compact = W < 720;
    const R = Math.min(W * (compact ? .33 : .23), H * .35, 240), cx = W * (compact ? .25 : .29), cy = H * .48;
    for (let i = 0; i < N; i++) {
      let x = bx[i], y = by[i], z = bz[i];
      if (w.thinking > .001) {
        const a = w.thinking * .55 * Math.sin(t * 2.2 + y * 5), c = Math.cos(a), s = Math.sin(a), nx = x * c - z * s;
        z = x * s + z * c; x = nx;
      }
      let r = 1 + .025 * Math.sin(t * .9 + ph[i]) * (w.idle + .4);
      r += w.listening * (.02 + level * .18) * Math.sin(x * 6 + t * 5) * Math.sin(y * 7 - t * 4);
      r += w.thinking * .05 * Math.sin(ph[i] + t * 6);
      r += w.speaking * (.01 + level * .16) * Math.sin(Math.acos(Math.max(-1, Math.min(1, z))) * 7 - t * 9);
      x *= r; y *= r; z *= r;
      const x1 = x * cr + z * sr, z1 = -x * sr + z * cr;
      const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct, p = 3.2 / (3.2 - z2);
      sx[i] = cx + x1 * R * p; sy[i] = cy + y2 * R * p; sz[i] = z2;
    }
    let base = mix(mix(colors.orb, colors.cool, w.listening), colors.hot, w.thinking * .8);
    if (this.target === 'success') base = mix(base, colors.success, .65);
    if (this.target === 'error') base = mix(base, colors.error, .65);
    ctx.clearRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.5);
    glow.addColorStop(0, rgba(base, (colors.dark ? .16 : .1) + level * .1 + w.thinking * .06));
    glow.addColorStop(.5, rgba(base, .03)); glow.addColorStop(1, rgba(base, 0));
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = colors.dark ? 'lighter' : 'source-over';
    const lineAlpha = colors.dark ? [.05, .12, .26] : [.06, .13, .3];
    const dotAlpha = colors.dark ? [.25, .55, .95] : [.2, .45, .85];
    const dotColor = colors.dark ? mix(base, [255, 244, 228], .35) : base;
    const wobble = .18 + w.thinking * .35 + level * .25;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let e = 0; e < E; e++) {
        const a = edges[e * 2], b = edges[e * 2 + 1];
        if (layer((sz[a] + sz[b]) / 2) !== k) continue;
        const ax = sx[a], ay = sy[a], bx2 = sx[b], by2 = sy[b], o = Math.sin(t * 1.7 + e * .37) * wobble;
        ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx2) / 2 - (by2 - ay) * o, (ay + by2) / 2 + (bx2 - ax) * o, bx2, by2);
      }
      ctx.strokeStyle = rgba(base, lineAlpha[k] * (1 + level * .6)); ctx.lineWidth = k === 2 ? .8 : .6; ctx.stroke();
    }
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (layer(sz[i]) !== k) continue;
        const s = .6 + (sz[i] + 1) * .7 + level * .5; ctx.rect(sx[i] - s / 2, sy[i] - s / 2, s, s);
      }
      ctx.fillStyle = rgba(dotColor, dotAlpha[k]); ctx.fill();
    }
    const spawn = (w.thinking * 90 + w.speaking * 12) * dt;
    for (let s = 0; s < spawn; s++) if (Math.random() < spawn - s) this.sparks.push({ e: (Math.random() * E) | 0, p: 0, v: 1.5 + Math.random() * 2 });
    ctx.beginPath();
    for (let s = this.sparks.length - 1; s >= 0; s--) {
      const sp = this.sparks[s]; sp.p += sp.v * dt;
      if (sp.p >= 1) { this.sparks.splice(s, 1); continue; }
      const a = edges[sp.e * 2], b = edges[sp.e * 2 + 1];
      if (sz[a] < -.2) continue;
      const x = sx[a] + (sx[b] - sx[a]) * sp.p, y = sy[a] + (sy[b] - sy[a]) * sp.p;
      ctx.moveTo(x + 2, y); ctx.arc(x, y, 2, 0, Math.PI * 2);
    }
    ctx.fillStyle = rgba(colors.spark, .9); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  }
}
