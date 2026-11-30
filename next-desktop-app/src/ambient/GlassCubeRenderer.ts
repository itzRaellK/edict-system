import type { NeuralState } from './ReferenceOrbRenderer';

// Caixa arredondada real: projeção, normais e reflexos são calculados na GPU.
// A malha pequena é construída uma vez; não há partículas, conexões ou blur.
const vertexSource = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform mat3 uRotation;
uniform vec2 uViewport;
out vec3 vPosition;
out vec3 vNormal;
out vec3 vLocalNormal;
void main() {
  vec3 p = uRotation * aPosition;
  float w = 6.0 - p.z;
  float scale = .51 * min(uViewport.x, uViewport.y) / uViewport.y;
  gl_Position = vec4(p.x * 6.0 * scale * uViewport.y / uViewport.x,
    -p.y * 6.0 * scale + .04 * w, -p.z / 3.0 * w, w);
  vPosition = p;
  vNormal = uRotation * aNormal;
  vLocalNormal = aNormal;
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec3 vLocalNormal;
uniform vec3 uAccent;
uniform float uLightTheme;
uniform float uBack;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 local = abs(normalize(vLocalNormal));
  vec3 view = normalize(vec3(0.0, 0.0, 6.0) - vPosition);
  vec3 key = normalize(vec3(-.65, -.75, 1.2));
  vec3 fill = normalize(vec3(.9, .25, .7));
  float bevel = smoothstep(.001, .045, 1.0 - max(local.x, max(local.y, local.z)));
  float pearl = pow(max(dot(n, normalize(key + view)), 0.0), 72.0);
  float cool = pow(max(dot(n, normalize(fill + view)), 0.0), 96.0);
  float fresnel = pow(1.0 - abs(dot(n, view)), 4.0);
  float diffuse = max(dot(n, key), 0.0);
  vec3 glass = vec3(.012, .015, .019) + diffuse * vec3(.008, .009, .011);
  vec3 warm = mix(vec3(.9, .91, .93), uAccent, .25);
  float edgeLight = pow(diffuse, 12.0) * .07 + pow(max(dot(n, fill), 0.0), 12.0) * .05;
  vec3 reflection = bevel * (warm * (pearl * .72 + edgeLight) + vec3(.65, .73, .84) * cool * .45
    + vec3(.19, .21, .24) * fresnel);
  if (uBack > .5) {
    outColor = vec4(glass + reflection * .10, mix(.12, .22, uLightTheme));
  } else {
    outColor = vec4(glass + reflection, mix(.87, .96, uLightTheme));
  }
}`;

let cachedMesh: { vertices: Float32Array; indices: Uint16Array } | undefined;
function roundedBox() {
  const vertices: number[] = [], indices: number[] = [];
  const radius = .18, core = 1 - radius;
  const steps = [-1, -.985, -.95, -.89, -core, 0, core, .89, .95, .985, 1];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const first = (axis + 1) % 3, second = (axis + 2) % 3;
    const offset = vertices.length / 6;
    for (const v of steps) for (const u of steps) {
      const position = [0, 0, 0]; position[axis] = sign; position[first] = u; position[second] = v;
      const center = position.map(value => Math.max(-core, Math.min(core, value)));
      const delta = position.map((value, i) => value - center[i]);
      const length = Math.hypot(...delta);
      const normal = delta.map(value => value / length);
      vertices.push(...center.map((value, i) => value + normal[i] * radius), ...normal);
    }
    for (let y = 0; y < steps.length - 1; y++) for (let x = 0; x < steps.length - 1; x++) {
      const a = offset + y * steps.length + x, b = a + 1, c = a + steps.length, d = c + 1;
      // Y é invertido na projeção para coincidir com as coordenadas da interface.
      if (sign > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

export class GlassCubeRenderer {
  private gl: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private vertexBuffer: WebGLBuffer | null = null;
  private indexBuffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private mesh = cachedMesh ??= roundedBox();
  private rotation = new Float32Array(9);
  private state: NeuralState = 'idle';
  private accent = [213 / 255, 195 / 255, 165 / 255];
  private light = false;
  private time = 0;
  private last = 0;
  private width = 0;
  private height = 0;
  private raf = 0;
  private stopped = false;
  private resizeObserver: ResizeObserver;
  private themeObserver: MutationObserver;

  constructor(private canvas: HTMLCanvasElement, private animated: boolean) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('Renderização 3D indisponível.');
    this.gl = gl;
    this.initialize();
    canvas.dataset.renderer = 'glass-cube';
    this.resizeObserver = new ResizeObserver(this.resize); this.resizeObserver.observe(canvas);
    this.themeObserver = new MutationObserver(this.readColors);
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    canvas.addEventListener('webglcontextlost', this.contextLost);
    canvas.addEventListener('webglcontextrestored', this.contextRestored);
    document.addEventListener('visibilitychange', this.restart);
    this.readColors(); this.resize();
  }

  private initialize() {
    const gl = this.gl;
    const shader = (type: number, source: string) => {
      const result = gl.createShader(type);
      if (!result) throw new Error('Renderização 3D indisponível.');
      gl.shaderSource(result, source); gl.compileShader(result);
      if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) { gl.deleteShader(result); throw new Error('Não foi possível preparar o cubo.'); }
      return result;
    };
    const vertex = shader(gl.VERTEX_SHADER, vertexSource), fragment = shader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    if (!program) { gl.deleteShader(vertex); gl.deleteShader(fragment); throw new Error('Renderização 3D indisponível.'); }
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); throw new Error('Não foi possível preparar o cubo.'); }
    this.program = program; gl.useProgram(program);
    this.vertexBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.mesh.vertices, gl.STATIC_DRAW);
    for (const [attribute, offset] of [['aPosition', 0], ['aNormal', 12]] as const) {
      const location = gl.getAttribLocation(program, attribute);
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, offset);
    }
    this.indexBuffer = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mesh.indices, gl.STATIC_DRAW);
    for (const name of ['uRotation', 'uViewport', 'uAccent', 'uLightTheme', 'uBack']) this.uniforms[name] = gl.getUniformLocation(program, name);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  setState(state: NeuralState) { this.state = state; this.readColors(); }
  setAnimated(animated: boolean) { this.animated = animated; this.restart(); }
  destroy() {
    this.stopped = true; cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect(); this.themeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.restart);
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
    this.gl.deleteBuffer(this.vertexBuffer); this.gl.deleteBuffer(this.indexBuffer); this.gl.deleteProgram(this.program);
  }
  private contextLost = (event: Event) => { event.preventDefault(); cancelAnimationFrame(this.raf); };
  private contextRestored = () => { if (!this.stopped) { this.initialize(); this.resize(); } };
  private readColors = () => {
    const css = getComputedStyle(this.canvas);
    const property = this.state === 'error' ? '--color-danger' : this.state === 'success' ? '--color-success' : '--color-accent';
    const value = css.getPropertyValue(property).trim().replace('#', '');
    this.accent = [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
    this.light = document.documentElement.dataset.theme === 'light'; this.draw();
  };
  private resize = () => {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width; this.height = rect.height;
    const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1_800_000 / Math.max(1, rect.width * rect.height)));
    this.canvas.width = Math.round(rect.width * dpr); this.canvas.height = Math.round(rect.height * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height); this.restart();
  };
  private restart = () => {
    cancelAnimationFrame(this.raf); this.last = 0;
    if (this.stopped || this.gl.isContextLost()) return;
    this.draw();
    if (this.animated && !document.hidden && this.width && this.height) this.raf = requestAnimationFrame(this.frame);
  };
  private frame = (now: number) => {
    if (this.stopped || !this.animated || document.hidden || this.gl.isContextLost()) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, .05) : 1 / 60;
    this.last = now; this.time += dt;
    this.draw(); this.raf = requestAnimationFrame(this.frame);
  };
  private draw() {
    if (!this.width || !this.height || this.stopped || this.gl.isContextLost()) return;
    const t = this.time, yaw = -.56 + t * .035, tilt = .29 + t * .035 / Math.sqrt(2), roll = t * .035 / Math.sqrt(3);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll);
    this.rotation.set([cr * cy - sr * st * sy, sr * cy + cr * st * sy, -ct * sy,
      -sr * ct, cr * ct, st,
      cr * sy + sr * st * cy, sr * sy - cr * st * cy, ct * cy]);
    const { gl, uniforms: u } = this;
    gl.useProgram(this.program); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(u.uRotation, false, this.rotation);
    gl.uniform2f(u.uViewport, this.width, this.height);
    gl.uniform3fv(u.uAccent, this.accent); gl.uniform1f(u.uLightTheme, this.light ? 1 : 0);
    gl.depthMask(false); gl.cullFace(gl.FRONT); gl.uniform1f(u.uBack, 1);
    gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true); gl.cullFace(gl.BACK); gl.uniform1f(u.uBack, 0);
    gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  }
}
