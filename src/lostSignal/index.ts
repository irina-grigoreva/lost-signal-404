// LOST SIGNAL — data reconstruction. One rAF loop drives the grid (2D) and the volumetric 404 (WebGL).
import { gsap } from 'gsap'
import { buildField, FIELD_D, FIELD_H, FIELD_W, type Field } from './digits'
import { createRenderer, drawFallback, type Renderer } from './gl'
import { createGrid, type Anchor } from './grid'

export interface LostSignal {
  setRunning(on: boolean): void
  setReduced(on: boolean): void
  dispose(): void
}

interface Opts { reduced: boolean }

const FINAL = { awake: 1, conn: 1, pulses: 0, prog: 1, line: 1, settle: 1, sweep: -999 }

// points on the digits' real edges where data routes attach: [edge x, edge y, wake x, wake y] in field units
const ANCHORS: Record<string, [number, number, number, number]> = {
  s1top: [72, 0, 72, 12],
  otop: [162, 4.2, 163, 15],
  rbar: [360, 104, 348, 104],
  s1bot: [72, 150, 72, 138],
  obot: [200, 145.8, 199, 135],
  s3bot: [332, 150, 332, 138],
}

export function createLostSignal(hero: HTMLElement, gridCanvas: HTMLCanvasElement, glCanvas: HTMLCanvasElement, opts: Opts): LostSignal {
  const coarse = window.matchMedia('(pointer: coarse)').matches
  let reduced = opts.reduced
  let mobile = window.innerWidth < 768 || coarse
  const weak = (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory || 8) <= 4
  let level = 0

  // a signal that travelled a route into a digit wakes a small group of particles there
  const onSignal = (ux: number, uy: number) => {
    if (reduced) return
    rec = { x: ux, y: uy, t: time, r: 24 }
    lastRec = time
  }
  const grid = createGrid(gridCanvas, { mobile, onSignal })
  const state = { awake: 0, conn: 0, pulses: 0, prog: 0, line: 0, settle: 0, sweep: -999 }
  let tl: gsap.core.Timeline | undefined

  let renderer: Renderer | null = createRenderer(glCanvas, () => { renderer = null; fallback() })
  let field: Field | null = null
  let gw = 0, gh = 0, gdpr = 1

  const ptr = { x: 0, y: 0, tx: 0, ty: 0, s: 0, inside: false, trailX: 0, trailY: 0, trailS: 0, parX: 0, parY: 0 }
  let rect = hero.getBoundingClientRect()
  let glRect = glCanvas.getBoundingClientRect()
  let dirty = false
  let rec = { x: 0, y: 0, t: -999, r: 24 }
  let lastRec = -10

  let time = 0, last = 0, raf = 0, running = false
  let acc = 0, accN = 0

  function fallback() {
    if (!field) return
    drawFallback(glCanvas, field, gw, gh, gdpr, window.innerWidth > 900)
  }

  function layout() {
    mobile = window.innerWidth < 768 || coarse
    gw = glCanvas.offsetWidth; gh = glCanvas.offsetHeight
    if (!gw || !gh) return
    gdpr = Math.min(window.devicePixelRatio || 1, (mobile ? 1.5 : 2) * (level >= 1 ? 0.75 : 1))
    const wide = window.innerWidth > 900
    const q = (mobile ? 0.8 : 1) * (weak ? 0.85 : 1)
    let s: number
    if (renderer) s = renderer.layout(gw, gh, gdpr, wide)
    else s = Math.min((gw * (wide ? 0.76 : 0.92)) / FIELD_W, (gh * 0.62) / FIELD_H, 2.25)
    field = buildField(Math.max(2.6, Math.min(5.4, 5.8 / s)) / Math.sqrt(q))
    if (renderer) {
      renderer.setField(field)
      renderer.setDrawFraction(level >= 2 ? 0.55 : level >= 1 ? 0.75 : 1)
    } else fallback()

    // project the digits' real edges to page space so routes attach exactly to them
    const ox = glCanvas.offsetLeft, oy = glCanvas.offsetTop
    const proj = (ux: number, uy: number, uz: number): [number, number] => {
      const [x, y] = renderer ? renderer.project(ux, uy, uz) : [gw / 2 + (ux - FIELD_W / 2) * s, gh / 2 + (uy - FIELD_H / 2) * s]
      return [x + ox, y + oy]
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const [ux, uy] of [[0, 0], [FIELD_W, 0], [0, FIELD_H], [FIELD_W, FIELD_H]]) for (const uz of [0, -FIELD_D]) {
      const [x, y] = proj(ux, uy, uz)
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
    }
    const anchors: Record<string, Anchor> = {}
    for (const [k, [ex, ey, wx, wy]] of Object.entries(ANCHORS)) {
      const [x, y] = proj(ex, ey, 0)
      anchors[k] = { x, y, ux: wx, uy: wy }
    }
    const stacked = !wide
    const hw = hero.clientWidth, hh = hero.clientHeight
    const allow = stacked ? { x: 0, y: oy - 8, w: hw, h: hh - oy + 8 } : { x: ox, y: 0, w: hw - ox, h: hh }
    grid.resize({
      box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      anchors, allow,
      top: stacked ? oy - 8 : oy + 24,
      stacked,
      focus: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
    })
    rect = hero.getBoundingClientRect(); glRect = glCanvas.getBoundingClientRect()
    renderOnce()
  }

  function frame(dt: number) {
    const k = (rate: number) => 1 - Math.exp(-dt * rate)
    const px = ptr.x, py = ptr.y
    ptr.x += (ptr.tx - ptr.x) * k(14); ptr.y += (ptr.ty - ptr.y) * k(14)
    ptr.trailX += (ptr.x - ptr.trailX) * k(4.5); ptr.trailY += (ptr.y - ptr.trailY) * k(4.5)
    ptr.s += ((ptr.inside ? 1 : 0) - ptr.s) * k(ptr.inside ? 9 : 3.2)
    ptr.trailS += (ptr.s - ptr.trailS) * k(3)
    const useParallax = !mobile && !coarse
    const nx = ptr.inside ? Math.max(-1, Math.min(1, (ptr.tx - rect.width / 2) / (rect.width / 2))) : 0
    const ny = ptr.inside ? Math.max(-1, Math.min(1, (ptr.ty - rect.height / 2) / (rect.height / 2))) : 0
    ptr.parX += ((useParallax ? nx : 0) - ptr.parX) * k(2.6)
    ptr.parY += ((useParallax ? ny : 0) - ptr.parY) * k(2.6)

    // frequency-limited recovery glow when the cursor sweeps through the digits
    if (renderer && field && ptr.inside && time - lastRec > 1.8) {
      const gx = ptr.x - (glRect.left - rect.left), gy = ptr.y - (glRect.top - rect.top)
      const [ux, uy] = renderer.toUnits(gx, gy)
      const speed = Math.hypot(ptr.x - px, ptr.y - py) / Math.max(dt, 0.001)
      if (speed > 140 && ux > -10 && ux < FIELD_W + 10 && uy > -10 && uy < FIELD_H + 10) { rec = { x: ux, y: uy, t: time, r: 30 }; lastRec = time }
    }

    grid.draw({ time, dt, awake: state.awake, conn: state.conn, pulses: state.pulses, ptrX: ptr.x, ptrY: ptr.y, ptrS: ptr.s, parX: ptr.parX, parY: ptr.parY }, true)
    renderGL(true)

    // adaptive quality: thin the field if the device cannot hold ~40fps
    if (time > 3.2 && level < 2) {
      acc += dt; accN++
      if (accN >= 90) {
        if (acc / accN > 0.026) { level++; layout() }
        acc = 0; accN = 0
      }
    }
  }

  function renderGL(live: boolean) {
    if (!renderer || renderer.isLost()) return
    const gx = ptr.x - (glRect.left - rect.left), gy = ptr.y - (glRect.top - rect.top)
    const tx = ptr.trailX - (glRect.left - rect.left), ty = ptr.trailY - (glRect.top - rect.top)
    renderer.render({
      time, prog: state.prog, settle: state.settle, awake: state.awake, lineA: state.line, sweepX: state.sweep,
      mx: gx, my: gy, ms: live ? ptr.s : 0, tx, ty, ts: live ? ptr.trailS : 0,
      recX: rec.x, recY: rec.y, recT: rec.t, recR: rec.r, parX: live ? ptr.parX : 0, parY: live ? ptr.parY : 0,
    })
  }

  function renderOnce() {
    if (!reduced && running) return
    if (reduced) Object.assign(state, FINAL)
    grid.draw({ time, dt: 0, awake: state.awake, conn: state.conn, pulses: 0, ptrX: 0, ptrY: 0, ptrS: 0, parX: 0, parY: 0 }, false)
    renderGL(false)
  }

  function tick(ts: number) {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (ts - last) / 1000)
    last = ts; time += dt
    if (dirty) { rect = hero.getBoundingClientRect(); glRect = glCanvas.getBoundingClientRect(); dirty = false }
    frame(dt)
  }

  function buildTimeline() {
    tl?.kill()
    Object.assign(state, { awake: 0, conn: 0, pulses: 0, prog: 0, line: 0, settle: 0, sweep: -999 })
    tl = gsap.timeline({ paused: true })
      // 0–0.4 initialisation · 0.4–1.0 acquisition · 1.0–2.0 reconstruction · 2.0–2.5 stabilisation
      .to(state, { awake: 1, duration: 0.4, ease: 'power1.out' }, 0)
      .to(state, { conn: 1, duration: 0.9, ease: 'power2.inOut' }, 0.05)
      .set(state, { pulses: 1 }, 2.0)
      .set(state, { sweep: -40 }, 1.95)
      .to(state, { prog: 1, duration: 1.6, ease: 'none' }, 0.4)
      .to(state, { line: 1, duration: 0.9, ease: 'power1.inOut' }, 1.1)
      .to(state, { settle: 1, duration: 0.8, ease: 'power1.inOut' }, 1.7)
      .to(state, { sweep: FIELD_W + 40, duration: 0.6, ease: 'power1.inOut' }, 1.95)
      .set(state, { sweep: -999 })
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType === 'touch' || reduced) return
    if (dirty) { rect = hero.getBoundingClientRect(); glRect = glCanvas.getBoundingClientRect(); dirty = false }
    ptr.tx = e.clientX - rect.left; ptr.ty = e.clientY - rect.top
    if (!ptr.inside) { ptr.inside = true; ptr.x = ptr.tx; ptr.y = ptr.ty; ptr.trailX = ptr.tx; ptr.trailY = ptr.ty }
  }
  const onLeave = () => { ptr.inside = false }
  const onScroll = () => { dirty = true }

  hero.addEventListener('pointermove', onMove)
  hero.addEventListener('pointerleave', onLeave)
  window.addEventListener('scroll', onScroll, { passive: true })

  let raf2 = 0
  const ro = new ResizeObserver(() => { cancelAnimationFrame(raf2); raf2 = requestAnimationFrame(() => { dirty = true; layout() }) })
  ro.observe(hero); ro.observe(glCanvas)

  buildTimeline()
  layout()
  if (reduced) { Object.assign(state, FINAL); renderOnce() }

  return {
    setRunning(on) {
      if (on && !reduced && !running) {
        running = true; last = performance.now()
        tl?.resume(); raf = requestAnimationFrame(tick)
      } else if (!on && running) {
        running = false; cancelAnimationFrame(raf); tl?.pause()
      }
    },
    setReduced(on) {
      if (on === reduced) return
      reduced = on
      if (on) { running = false; cancelAnimationFrame(raf); tl?.pause(); ptr.inside = false; Object.assign(state, FINAL); renderOnce() }
      else { buildTimeline(); time = 0 }
    },
    dispose() {
      running = false
      cancelAnimationFrame(raf); cancelAnimationFrame(raf2)
      tl?.kill()
      ro.disconnect()
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('scroll', onScroll)
      renderer?.dispose()
    },
  }
}
