// Adaptado da esfera Fibonacci e dos fios elásticos do Friday, do autor do Edict.
// https://github.com/itzRaellK/friday-voice-tutor/blob/main/src/renderer/src/orb/OrbRenderer.ts
import { OrbMotion, orbStates, type NeuralState } from './OrbMotion';

type RGB = [number, number, number];
type Geometry = ReturnType<typeof buildGeometry>;
const geometryCache = new Map<number, Geometry>();
const rgba = ([r, g, b]: RGB, alpha: number) => `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
const depth = (z: number) => z < -.18 ? 0 : z < .42 ? 1 : 2;

function buildGeometry(count: number) {
  const x = new Float32Array(count), y = new Float32Array(count), z = new Float32Array(count);
  const phase = new Float32Array(count);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const displacement = 1.15 / Math.sqrt(count);
  for (let i = 0; i < count; i++) {
    const latitude = Math.acos(1 - 2 * (i + .5) / count) + Math.sin(i * 5.31) * displacement;
    const radius = Math.sin(latitude);
    const angle = i * goldenAngle + Math.sin(i * 2.71) * displacement / Math.max(.3, radius);
    y[i] = Math.cos(latitude);
    x[i] = Math.cos(angle) * radius;
    z[i] = Math.sin(angle) * radius;
    phase[i] = angle % (2 * Math.PI);
  }

  const edges: number[] = [], seen = new Set<number>();
  const nearest = new Int32Array(3), distances = new Float32Array(3);
  for (let i = 0; i < count; i++) {
    distances.fill(Infinity);
    for (let j = 0; j < count; j++) {
      if (j === i) continue;
      const distance = (x[i] - x[j]) ** 2 + (y[i] - y[j]) ** 2 + (z[i] - z[j]) ** 2;
      if (distance >= distances[2]) continue;
      let slot = 2;
      while (slot > 0 && distance < distances[slot - 1]) {
        nearest[slot] = nearest[slot - 1];
        distances[slot] = distances[slot - 1];
        slot--;
      }
      nearest[slot] = j;
      distances[slot] = distance;
    }
    for (const j of nearest) {
      const key = Math.min(i, j) * count + Math.max(i, j);
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push(i, j);
    }
  }
  return { count, x, y, z, phase, edges: Int32Array.from(edges) };
}

function geometryFor(count: number) {
  const cached = geometryCache.get(count);
  if (cached) return cached;
  const geometry = buildGeometry(count);
  geometryCache.set(count, geometry);
  return geometry;
}

function readColor(css: CSSStyleDeclaration, name: string, fallback: RGB): RGB {
  const value = css.getPropertyValue(name).trim();
  if (!/^#[0-9a-f]{6}$/i.test(value)) return fallback;
  return [1, 3, 5].map(start => parseInt(value.slice(start, start + 2), 16)) as RGB;
}

export class NeuralOrbRenderer {
  private ctx: CanvasRenderingContext2D;
  private motion = new OrbMotion();
  private colors!: Record<NeuralState, RGB>;
  private base!: RGB;
  /** Glass reflection; null uses the state color (dark themes). Light sets white, so the reflection stays light. */
  private highlight: RGB|null = null;
  private last = 0;
  private width = 0;
  private height = 0;
  private compact = false;
  private frameId = 0;
  private geometry?: Geometry;
  private screenX = new Float32Array(720);
  private screenY = new Float32Array(720);
  private screenZ = new Float32Array(720);
  private observer: ResizeObserver;
  private themeObserver: MutationObserver;

  constructor(private canvas: HTMLCanvasElement, private animated: boolean, private readLevel: () => number) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas indisponível.');
    this.ctx = context;
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    this.themeObserver = new MutationObserver(this.readColors);
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', this.restart);
    canvas.dataset.renderer = 'neural-orb';
    this.readColors();
    this.resize();
  }

  setState(state: NeuralState) {
    this.motion.setState(state);
    if (!this.animated && !document.hidden) this.draw(0);
  }

  setAnimated(animated: boolean) {
    this.animated = animated;
    this.restart();
  }

  destroy() {
    cancelAnimationFrame(this.frameId);
    this.observer.disconnect();
    this.themeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.restart);
  }

  private readColors = () => {
    const css = getComputedStyle(this.canvas);
    this.base = readColor(css, '--orb-core', [7, 8, 10]);
    this.highlight = css.getPropertyValue('--orb-highlight').trim() ? readColor(css, '--orb-highlight', [255, 255, 255]) : null;
    this.colors = Object.fromEntries(orbStates.map(state =>
      [state, readColor(css, `--orb-${state}`, [112, 119, 131])]
    )) as Record<NeuralState, RGB>;
    if (!document.hidden) this.draw(0);
  };

  private resize = () => {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    if (width && height) {
      this.compact = Math.min(width, height) < 120;
      this.geometry = geometryFor(this.compact ? 88 : this.screenX.length);
      const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(900_000 / (width * height)));
      this.canvas.width = Math.max(1, Math.round(width * dpr));
      this.canvas.height = Math.max(1, Math.round(height * dpr));
      this.ctx.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    }
    this.restart();
  };

  private restart = () => {
    cancelAnimationFrame(this.frameId);
    this.last = 0;
    if (document.hidden || !this.width || !this.height) return;
    this.draw(0);
    if (this.animated) this.frameId = requestAnimationFrame(this.frame);
  };

  private frame = (now: number) => {
    if (!this.animated || document.hidden || !this.width || !this.height) return;
    const elapsed = this.last ? (now - this.last) / 1000 : 1 / 60;
    if (elapsed >= (this.compact ? 0 : .030) || !this.last) {
      this.last = now;
      this.draw(elapsed);
    }
    this.frameId = requestAnimationFrame(this.frame);
  };

  private draw(dt: number) {
    const { geometry, ctx, width, height, screenX, screenY, screenZ } = this;
    if (!geometry || !width || !height) return;
    const { yaw, tilt, roll, phase, wave, light, audio } =
      this.motion.sample(dt, this.animated, dt > 0 ? this.readLevel() : 0);
    const xCenter = width / 2, yCenter = height / 2, radius = Math.min(width, height) * .39;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    for (let i = 0; i < geometry.count; i++) {
      const x = geometry.x[i], y = geometry.y[i], z = geometry.z[i];
      const scale = 1 + wave * Math.sin(phase + y * 7 + x * 2) +
        audio * Math.sin(phase * 1.7 + z * 8 + geometry.phase[i] * .14);
      const x1 = x * cy + z * sy, z1 = z * cy - x * sy;
      const y2 = y * ct - z1 * st, z2 = (y * st + z1 * ct) * scale;
      const perspective = 4 / (4 - z2);
      screenX[i] = xCenter + (x1 * cr - y2 * sr) * scale * radius * perspective;
      screenY[i] = yCenter + (x1 * sr + y2 * cr) * scale * radius * perspective;
      screenZ[i] = z2;
    }

    const color: RGB = [0, 0, 0];
    for (const state of orbStates) {
      const weight = this.motion.weights[state];
      for (let channel = 0; channel < 3; channel++) color[channel] += this.colors[state][channel] * weight;
    }
    const projectionRadius = radius * 1.033;
    const bloom = ctx.createRadialGradient(xCenter, yCenter, radius * .55, xCenter, yCenter, radius * 1.26);
    bloom.addColorStop(0, rgba(color, .08 + light * .37 + audio));
    bloom.addColorStop(.64, rgba(color, .035 + light * .14 + audio * .45));
    bloom.addColorStop(1, rgba(color, 0));
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, width, height);

    ctx.beginPath();
    ctx.arc(xCenter, yCenter, projectionRadius, 0, 2 * Math.PI);
    const glass = ctx.createRadialGradient(xCenter - radius * .38, yCenter - radius * .42, 0,
      xCenter - radius * .22, yCenter - radius * .25, projectionRadius * 1.18);
    glass.addColorStop(0, rgba(this.highlight ?? color, .48));
    glass.addColorStop(.39, rgba(this.base, .8));
    glass.addColorStop(1, rgba(this.base, .95));
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.lineWidth = this.compact ? .7 : 1.1;
    ctx.strokeStyle = rgba(color, .38 + light * .28);
    ctx.stroke();

    const { edges } = geometry;
    const wireAlpha = [.08, .22, .44], nodeAlpha = [.14, .42, .74];
    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      for (let edge = 0; edge < edges.length; edge += 2) {
        const a = edges[edge], b = edges[edge + 1];
        if (depth((screenZ[a] + screenZ[b]) / 2) !== layer) continue;
        const ax = screenX[a], ay = screenY[a], bx = screenX[b], by = screenY[b];
        const bend = Math.sin(edge * .31 + phase) * (.15 + wave * 4);
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) / 2 - (by - ay) * bend, (ay + by) / 2 + (bx - ax) * bend, bx, by);
      }
      ctx.lineWidth = this.compact ? .55 : 1.15;
      ctx.strokeStyle = rgba(color, wireAlpha[layer] + light * (.03 + layer * .05));
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < geometry.count; i++) {
        if (depth(screenZ[i]) !== layer) continue;
        const crest = .5 + .5 * Math.sin(phase + geometry.y[i] * 7 + geometry.phase[i] * .25);
        const variation = .75 + .35 * Math.sin(geometry.phase[i] * 3.6) ** 2;
        const point = (this.compact ? .49 : 1.6) * variation *
          (.84 + Math.max(0, screenZ[i]) * .44 + light * (.21 + crest ** 3 * .65));
        ctx.moveTo(screenX[i] + point, screenY[i]);
        ctx.arc(screenX[i], screenY[i], point, 0, 2 * Math.PI);
      }
      ctx.fillStyle = rgba(color, nodeAlpha[layer] + light * .14);
      ctx.fill();
    }
  }
}
