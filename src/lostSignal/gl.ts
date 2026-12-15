// Raw WebGL particle renderer for the volumetric 404 (one Points draw + one Lines draw).
import { FIELD_D, FIELD_H, FIELD_W, LINE_STRIDE, STRIDE, type Field } from './digits'

export interface GLFrame {
  time: number
  prog: number
  settle: number
  awake: number
  lineA: number
  sweepX: number
  mx: number; my: number; ms: number
  tx: number; ty: number; ts: number
  recX: number; recY: number; recT: number; recR: number
  parX: number; parY: number
}

const POINT_VS = `
precision highp float;
attribute vec3 a_pos; attribute vec3 a_start; attribute vec4 a_p;
uniform mat4 u_mvp;
uniform float u_time, u_prog, u_settle, u_awake, u_dpr, u_camz, u_pt;
uniform vec3 u_mouse; uniform vec3 u_trail; uniform vec2 u_mr; uniform vec2 u_par;
uniform vec4 u_rec; uniform vec2 u_sweep;
varying vec3 v_c; varying float v_a;
float hash(float n){ return fract(sin(n)*43758.5453123); }
void main(){
  float seed=a_p.x, kind=a_p.y, layer=a_p.z, size=a_p.w;
  float isEdge = step(0.5,kind)*(1.0-step(1.5,kind));
  float isWall = step(1.5,kind);
  float base = mix(0.30, 0.0, isEdge);
  base = mix(base, 0.44, isWall);
  float delay = base + 0.20*seed + 0.16*layer + 0.16*clamp(a_pos.x/360.0,0.0,1.0);
  float t = u_prog*1.42;
  float k = clamp((t-delay)/0.40,0.0,1.0);
  float e = mix(k*k*(3.0-2.0*k), 1.0-pow(1.0-k,3.0), 0.5);
  vec3 p = mix(a_start, a_pos, e);
  p.y += sin(e*3.14159)*(seed-0.5)*26.0;
  float amb = u_settle;
  p.z += sin(u_time*0.35+seed*40.0)*0.9*(0.3+layer)*amb;
  p.xy += vec2(sin(u_time*0.5+seed*91.0), cos(u_time*0.43+seed*57.0))*0.22*amb;
  p.xy += u_par*(1.0-layer)*e;
  vec2 d = p.xy - u_mouse.xy; float dl = length(d)+0.0001;
  float f = exp(-pow(dl/u_mr.x,2.0))*u_mouse.z;
  vec2 d2 = p.xy - u_trail.xy; float dl2 = length(d2)+0.0001;
  float f2 = exp(-pow(dl2/(u_mr.x*1.4),2.0))*u_trail.z;
  p.xy += (d/dl)*f*u_mr.y*e + (d2/dl2)*f2*u_mr.y*0.45*e;
  p.z += (f+f2*0.5)*5.0*e;
  gl_Position = u_mvp*vec4(p,1.0);
  float sv = 0.88 + 0.24*hash(seed*17.3);
  gl_PointSize = size*sv*u_pt*u_dpr*(u_camz/gl_Position.w)*(1.0+0.45*f);

  vec3 silver=vec3(0.80,0.875,0.935);
  vec3 steel=vec3(0.451,0.600,0.722);
  vec3 gold=vec3(0.843,0.682,0.408);
  vec3 col = mix(silver, steel, layer);
  col = mix(col, vec3(0.86,0.92,0.97), 0.08*isEdge);
  float edgeF = (1.0-step(0.5,kind))*kind*2.5;
  float b = mix(1.06, 0.55, layer);
  // the rim is part of the cloud, not a separate outline; side faces sit in soft shade
  b *= 1.0 - 0.2*isEdge - 0.25*edgeF - 0.25*isWall;
  // soft directional light from the upper left, falling off across the structure
  b *= 1.0 + 0.26*(0.5 - a_pos.x/360.0) + 0.20*(0.45 - a_pos.y/150.0);
  b *= 0.86 + 0.28*hash(seed*53.1);
  b = mix(b*0.75, b, u_settle);
  b *= 1.0 + 0.05*sin(u_time*0.8+seed*60.0)*amb;
  // slow light wave across the front surface and calm drift of brightness between groups of particles
  float wv = exp(-pow((a_pos.x - (mod(u_time*16.0, 560.0) - 100.0) - a_pos.y*0.35)/46.0, 2.0));
  b += 0.16*wv*(1.0-layer)*amb;
  b *= 1.0 + 0.07*sin(a_pos.x*0.045 + u_time*0.30)*sin(a_pos.y*0.06 - u_time*0.22)*amb;
  float cyc = u_time*0.08 + seed*13.0;
  float gate = step(0.994, hash(floor(cyc)*7.31+seed*91.0));
  b *= 1.0 - gate*0.9*sin(3.14159*fract(cyc))*amb;
  b += f*0.55;
  float gflag = step(0.958, hash(seed*733.7))*(1.0-0.5*isWall);
  float gm = gflag*(0.30+0.30*sin(u_time*0.7+seed*30.0))*amb;
  float band = exp(-pow((a_pos.x-u_sweep.x)/u_sweep.y,2.0));
  gm += band*0.6*(1.0-0.3*layer);
  b += band*0.30;
  float rt = u_time-u_rec.z;
  // a signal reaching the structure wakes a small group of particles, then it settles again
  float env = smoothstep(0.0,0.35,rt)*exp(-max(rt-0.35,0.0)*1.25)*step(0.0,rt)*step(rt,5.0);
  float act = exp(-pow(length(a_pos.xy-u_rec.xy)/max(u_rec.w,1.0),2.0))*env*(1.0-0.5*layer);
  gm += act*0.45;
  b += act*0.7;
  col = mix(col, gold, clamp(gm,0.0,1.0));
  v_c = col*clamp(b,0.0,1.4);
  float a = mix(0.16,1.0,e)*u_awake*mix(1.0,0.8,layer)*(0.72+0.28*hash(seed*31.7))*(1.0-0.2*edgeF);
  v_a = clamp(a,0.0,1.0);
}`

const POINT_FS = `
precision mediump float;
varying vec3 v_c; varying float v_a;
void main(){
  float d = length(gl_PointCoord-0.5);
  float a = smoothstep(0.5,0.12,d)*v_a;
  gl_FragColor = vec4(v_c*a, a);
}`

const LINE_VS = `
precision highp float;
attribute vec4 a_pos;
uniform mat4 u_mvp; uniform float u_a;
varying float v_x; varying float v_al;
void main(){ gl_Position = u_mvp*vec4(a_pos.xyz,1.0); v_x=a_pos.x; v_al=a_pos.w*u_a; }`

const LINE_FS = `
precision mediump float;
uniform vec2 u_sweep;
varying float v_x; varying float v_al;
void main(){
  float band = exp(-pow((v_x-u_sweep.x)/u_sweep.y,2.0));
  vec3 c = mix(vec3(0.643,0.776,0.875), vec3(0.843,0.682,0.408), clamp(band,0.0,1.0));
  float a = v_al*(1.0+band*1.2);
  gl_FragColor = vec4(c*a, a);
}`

function compile(gl: WebGLRenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
    return s
  }
  const p = gl.createProgram()!
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs)
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link')
  gl.deleteShader(v); gl.deleteShader(f)
  return p
}

export interface Renderer {
  layout(w: number, h: number, dpr: number, wide: boolean): number
  setField(f: Field): void
  setDrawFraction(f: number): void
  toUnits(px: number, py: number): [number, number]
  lift(): number
  project(ux: number, uy: number, uz: number): [number, number]
  radii(): { r: number; d: number }
  render(fr: GLFrame): void
  isLost(): boolean
  dispose(): void
}

export function createRenderer(canvas: HTMLCanvasElement, onLost: () => void): Renderer | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' }) as WebGLRenderingContext | null
  if (!gl) return null
  let pp: WebGLProgram, lp: WebGLProgram
  try { pp = compile(gl, POINT_VS, POINT_FS); lp = compile(gl, LINE_VS, LINE_FS) } catch { return null }

  const U = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n)
  const pu = {
    mvp: U(pp, 'u_mvp'), time: U(pp, 'u_time'), prog: U(pp, 'u_prog'), settle: U(pp, 'u_settle'), awake: U(pp, 'u_awake'),
    dpr: U(pp, 'u_dpr'), camz: U(pp, 'u_camz'), pt: U(pp, 'u_pt'), mouse: U(pp, 'u_mouse'), trail: U(pp, 'u_trail'),
    mr: U(pp, 'u_mr'), par: U(pp, 'u_par'), rec: U(pp, 'u_rec'), sweep: U(pp, 'u_sweep'),
  }
  const lu = { mvp: U(lp, 'u_mvp'), a: U(lp, 'u_a'), sweep: U(lp, 'u_sweep') }
  const pa = { pos: gl.getAttribLocation(pp, 'a_pos'), start: gl.getAttribLocation(pp, 'a_start'), p: gl.getAttribLocation(pp, 'a_p') }
  const la = gl.getAttribLocation(lp, 'a_pos')
  const pbuf = gl.createBuffer()!, lbuf = gl.createBuffer()!

  let W = 1, H = 1, dpr = 1, s = 1, wide = true, lift = 0
  let count = 0, drawCount = 0, lineVerts = 0, fraction = 1
  let lost = false
  const mvp = new Float32Array(16)
  const FOV = (24 * Math.PI) / 180
  let camZ = 1000

  const onCtxLost = (e: Event) => { e.preventDefault(); lost = true; onLost() }
  canvas.addEventListener('webglcontextlost', onCtxLost)

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.disable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)

  function perspective(aspect: number, near: number, far: number) {
    const f = 1 / Math.tan(FOV / 2)
    mvp.fill(0)
    mvp[0] = f / aspect; mvp[5] = f
    mvp[10] = (far + near) / (near - far); mvp[11] = -1
    mvp[14] = (2 * far * near) / (near - far)
  }
  const mTrans = (x: number, y: number, z: number) => {
    for (let r = 0; r < 4; r++) mvp[12 + r] += mvp[r] * x + mvp[4 + r] * y + mvp[8 + r] * z
  }
  const mScale = (x: number, y: number, z: number) => {
    for (let r = 0; r < 4; r++) { mvp[r] *= x; mvp[4 + r] *= y; mvp[8 + r] *= z }
  }
  const mRotX = (a: number) => {
    const c = Math.cos(a), sn = Math.sin(a)
    for (let r = 0; r < 4; r++) { const c1 = mvp[4 + r], c2 = mvp[8 + r]; mvp[4 + r] = c1 * c + c2 * sn; mvp[8 + r] = -c1 * sn + c2 * c }
  }
  const mRotY = (a: number) => {
    const c = Math.cos(a), sn = Math.sin(a)
    for (let r = 0; r < 4; r++) { const c0 = mvp[r], c2 = mvp[8 + r]; mvp[r] = c0 * c - c2 * sn; mvp[8 + r] = c0 * sn + c2 * c }
  }

  // a fixed delicate three-quarter view reveals the extrusion; the cursor only adds ~1° on top
  function build(parX: number, parY: number) {
    perspective(W / H, 50, camZ + 3000)
    mTrans(0, lift, -camZ)
    mRotX((-4 + parY * 0.8) * Math.PI / 180)
    mRotY((-15 + parX * 1.4) * Math.PI / 180)
    mScale(s, -s, s)
    mTrans(-FIELD_W / 2, -FIELD_H / 2, FIELD_D / 2)
  }

  return {
    layout(w, h, d, isWide) {
      W = w; H = h; dpr = d; wide = isWide
      canvas.width = Math.max(1, Math.round(w * d)); canvas.height = Math.max(1, Math.round(h * d))
      gl.viewport(0, 0, canvas.width, canvas.height)
      camZ = h / 2 / Math.tan(FOV / 2)
      lift = 0
      s = Math.min((w * (isWide ? 0.76 : 0.92)) / FIELD_W, (h * 0.62) / FIELD_H, 2.25)
      return s
    },
    setField(f) {
      count = f.count; lineVerts = f.lineVerts
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, f.data, gl.STATIC_DRAW)
      gl.bindBuffer(gl.ARRAY_BUFFER, lbuf); gl.bufferData(gl.ARRAY_BUFFER, f.lines, gl.STATIC_DRAW)
      drawCount = Math.floor(count * fraction)
    },
    setDrawFraction(f) { fraction = f; drawCount = Math.floor(count * f) },
    toUnits(px, py) { return [FIELD_W / 2 + (px - W / 2) / s, FIELD_H / 2 + (py - H / 2 + lift) / s] },
    lift() { return lift },
    project(ux, uy, uz) {
      build(0, 0)
      const x = mvp[0] * ux + mvp[4] * uy + mvp[8] * uz + mvp[12]
      const y = mvp[1] * ux + mvp[5] * uy + mvp[9] * uz + mvp[13]
      const w = mvp[3] * ux + mvp[7] * uy + mvp[11] * uz + mvp[15]
      return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H]
    },
    radii() { return { r: (wide ? 92 : 64) / s, d: (wide ? 7 : 5) / s } },
    isLost() { return lost },
    render(fr) {
      if (lost || gl.isContextLost() || !count) return
      gl.clear(gl.COLOR_BUFFER_BIT)

      build(fr.parX, fr.parY)

      const [mx, my] = this.toUnits(fr.mx, fr.my)
      const [tx, ty] = this.toUnits(fr.tx, fr.ty)
      const { r, d } = this.radii()
      const sweepW = 38

      gl.useProgram(lp)
      gl.uniformMatrix4fv(lu.mvp, false, mvp)
      gl.uniform1f(lu.a, 0.09 * fr.lineA)
      gl.uniform2f(lu.sweep, fr.sweepX, sweepW)
      gl.bindBuffer(gl.ARRAY_BUFFER, lbuf)
      gl.enableVertexAttribArray(la)
      gl.vertexAttribPointer(la, 4, gl.FLOAT, false, LINE_STRIDE * 4, 0)
      if (fr.lineA > 0.001) gl.drawArrays(gl.LINES, 0, lineVerts)

      gl.useProgram(pp)
      gl.uniformMatrix4fv(pu.mvp, false, mvp)
      gl.uniform1f(pu.time, fr.time); gl.uniform1f(pu.prog, fr.prog); gl.uniform1f(pu.settle, fr.settle); gl.uniform1f(pu.awake, fr.awake)
      gl.uniform1f(pu.dpr, dpr); gl.uniform1f(pu.camz, camZ); gl.uniform1f(pu.pt, Math.max(2.3, Math.min(3.4, 2.1 + 0.38 * s)))
      gl.uniform3f(pu.mouse, mx, my, fr.ms); gl.uniform3f(pu.trail, tx, ty, fr.ts)
      gl.uniform2f(pu.mr, r, d)
      gl.uniform2f(pu.par, (fr.parX * 4.6) / s, (fr.parY * 3.45) / s)
      gl.uniform4f(pu.rec, fr.recX, fr.recY, fr.recT, fr.recR)
      gl.uniform2f(pu.sweep, fr.sweepX, sweepW)
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf)
      gl.enableVertexAttribArray(pa.pos); gl.vertexAttribPointer(pa.pos, 3, gl.FLOAT, false, STRIDE * 4, 0)
      gl.enableVertexAttribArray(pa.start); gl.vertexAttribPointer(pa.start, 3, gl.FLOAT, false, STRIDE * 4, 12)
      gl.enableVertexAttribArray(pa.p); gl.vertexAttribPointer(pa.p, 4, gl.FLOAT, false, STRIDE * 4, 24)
      gl.drawArrays(gl.POINTS, 0, drawCount)
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onCtxLost)
      gl.deleteBuffer(pbuf); gl.deleteBuffer(lbuf)
      gl.deleteProgram(pp); gl.deleteProgram(lp)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

// Quiet static fallback in the same language (no WebGL).
export function drawFallback(canvas: HTMLCanvasElement, f: Field, w: number, h: number, dpr: number, wide: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const s = Math.min((w * (wide ? 0.8 : 0.88)) / FIELD_W, (h * 0.62) / FIELD_H)
  const ox = w / 2 - (FIELD_W / 2) * s, oy = h / 2 - (FIELD_H / 2) * s
  for (let i = 0; i < f.count; i++) {
    const o = i * STRIDE
    const layer = f.data[o + 8], kind = f.data[o + 7]
    const a = (1 - layer * 0.7) * (kind === 1 ? 0.95 : 0.8)
    const c = layer > 0.5 ? '115,153,184' : '192,213,229'
    ctx.fillStyle = `rgba(${c},${a.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(ox + (f.data[o] - layer * 4) * s, oy + (f.data[o + 1] + layer * 2) * s, 1.0 + f.data[o + 9] * 0.65, 0, 6.2832)
    ctx.fill()
  }
}
