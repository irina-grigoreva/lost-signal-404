// Distributed data architecture around the 404:
//  L1 background grid (far dot lattice + line grid, cached, own parallax)
//  L2 data routing: leaders that leave the digits' real edges, asymmetric routes below, faint lines behind
//  L3 active nodes + sparse gold signals; every 8–12 s a signal travels a leader into a digit and wakes its particles.

export interface GridFrame {
  time: number
  dt: number
  awake: number
  conn: number
  pulses: number
  ptrX: number
  ptrY: number
  ptrS: number
  parX: number
  parY: number
}

interface Pt { x: number; y: number }
type Rect = { x: number; y: number; w: number; h: number }
export interface Anchor { x: number; y: number; ux: number; uy: number }
export interface GridLayout { box: Rect; anchors: Record<string, Anchor>; allow: Rect; top: number; stacked: boolean; focus: Pt }

type Kind = 'leader' | 'route' | 'behind'
interface Route { pts: Pt[]; cum: number[]; total: number; delay: number; kind: Kind; group: string; alpha: number; anchor?: Anchor; hot: number }
interface Node { x: number; y: number; size: number; route: number; next: number; start: number; gold: boolean; hot: number }
interface Pulse { r: number; d: number; dir: 1 | -1; speed: number; tail: number; travelled: number; signal: boolean; gain: number }
interface Flash { x: number; y: number; t: number }
interface Dust { x: number; y: number; vx: number; vy: number; r: number; a: number; ph: number }

const ILLUM_R = 170
const HOVER_R = 150
const M = 12
const PAR_FAR = 1.7, PAR_GRID = 3.5, PAR_NET = 4.6
const SWEEP_PERIOD = 14
const STEEL = '115,153,184'

export function createGrid(canvas: HTMLCanvasElement, opts: { mobile: boolean; onSignal?: (ux: number, uy: number) => void }) {
  const ctx = canvas.getContext('2d')!
  let cw = 0, ch = 0, dpr = 1, G = 44
  let far: HTMLCanvasElement | null = null
  let base: HTMLCanvasElement | null = null
  let bright: HTMLCanvasElement | null = null
  const mk = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')!] as const }
  const [tmp, tctx] = mk()
  const [sweep, sctx] = mk()
  const [net, nctx] = mk()
  const [mask, mctx] = mk()
  let routes: Route[] = []
  let nodes: Node[] = []
  let dust: Dust[] = []
  const pulses: Pulse[] = []
  const flashes: Flash[] = []
  let nextSignal = 3.2, nextAmbient = 6, lastGroup = ''
  let layout: GridLayout | undefined
  let focus: Pt = { x: 0, y: 0 }

  function layer(target: HTMLCanvasElement, paint: (c: CanvasRenderingContext2D) => void, leftFloor: number) {
    target.width = Math.round((cw + 2 * M) * dpr); target.height = Math.round((ch + 2 * M) * dpr)
    const c = target.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, M * dpr, M * dpr)
    paint(c)
    c.globalCompositeOperation = 'destination-in'
    const gh = c.createLinearGradient(-M, 0, cw + M, 0)
    gh.addColorStop(0, `rgba(0,0,0,${leftFloor})`)
    gh.addColorStop(0.28, `rgba(0,0,0,${leftFloor})`)
    gh.addColorStop(0.72, 'rgba(0,0,0,1)')
    gh.addColorStop(0.94, 'rgba(0,0,0,1)')
    gh.addColorStop(1, 'rgba(0,0,0,0.4)')
    c.fillStyle = gh; c.fillRect(-M, -M, cw + 2 * M, ch + 2 * M)
    const gv = c.createLinearGradient(0, -M, 0, ch + M)
    gv.addColorStop(0, 'rgba(0,0,0,0)')
    gv.addColorStop(0.12, 'rgba(0,0,0,1)')
    gv.addColorStop(0.84, 'rgba(0,0,0,1)')
    gv.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = gv; c.fillRect(-M, -M, cw + 2 * M, ch + 2 * M)
    c.globalCompositeOperation = 'source-over'
  }

  const lines = (minor: number, major: number, sub: number) => (c: CanvasRenderingContext2D) => {
    c.lineWidth = 1
    // half-cell subdivision: barely there, adds a finer drafting rhythm
    c.strokeStyle = `rgba(${STEEL},${sub})`
    c.beginPath()
    for (let i = -1; i * G <= cw + M; i++) { const x = i * G + G / 2 + 0.5; c.moveTo(x, -M); c.lineTo(x, ch + M) }
    for (let j = -1; j * G <= ch + M; j++) { const y = j * G + G / 2 + 0.5; c.moveTo(-M, y); c.lineTo(cw + M, y) }
    c.stroke()
    for (let i = -1; i * G <= cw + M; i++) {
      c.strokeStyle = `rgba(${STEEL},${((i % 4) + 4) % 4 === 0 ? major : minor})`
      c.beginPath(); c.moveTo(i * G + 0.5, -M); c.lineTo(i * G + 0.5, ch + M); c.stroke()
    }
    for (let j = -1; j * G <= ch + M; j++) {
      c.strokeStyle = `rgba(${STEEL},${((j % 4) + 4) % 4 === 0 ? major : minor})`
      c.beginPath(); c.moveTo(-M, j * G + 0.5); c.lineTo(cw + M, j * G + 0.5); c.stroke()
    }
    c.strokeStyle = `rgba(164,198,223,${major * 1.1})`
    for (let i = 0; i * G <= cw; i += 4) for (let j = 0; j * G <= ch; j += 4) {
      const x = i * G + 0.5, y = j * G + 0.5
      c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x + 4, y); c.moveTo(x, y - 4); c.lineTo(x, y + 4); c.stroke()
    }
  }

  const dots = (c: CanvasRenderingContext2D) => {
    const s = G * 0.75
    c.fillStyle = 'rgba(164,198,223,0.14)'
    for (let x = -M; x <= cw + M; x += s) for (let y = -M; y <= ch + M; y += s) c.fillRect(x, y, 1, 1)
  }

  // network fades: clean towards the copy, soft under the header, dissolving to the right and bottom edges
  function buildMask(L: GridLayout) {
    mask.width = Math.round(cw * dpr); mask.height = Math.round(ch * dpr)
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const gx = mctx.createLinearGradient(0, 0, cw, 0)
    const a0 = Math.max(0, L.allow.x / cw), a1 = Math.min(0.95, (L.allow.x + (L.stacked ? 20 : 150)) / cw)
    gx.addColorStop(0, 'rgba(0,0,0,0)')
    gx.addColorStop(a0, 'rgba(0,0,0,0)')
    gx.addColorStop(a1, 'rgba(0,0,0,1)')
    gx.addColorStop(Math.max(a1, 1 - 170 / cw), 'rgba(0,0,0,1)')
    gx.addColorStop(1, 'rgba(0,0,0,0.05)')
    mctx.fillStyle = gx; mctx.fillRect(0, 0, cw, ch)
    mctx.globalCompositeOperation = 'destination-in'
    const gy = mctx.createLinearGradient(0, 0, 0, ch)
    const t0 = Math.max(0, L.top / ch), t1 = Math.min(0.9, (L.top + 130) / ch)
    gy.addColorStop(0, 'rgba(0,0,0,0)')
    gy.addColorStop(t0, 'rgba(0,0,0,0)')
    gy.addColorStop(t1, 'rgba(0,0,0,1)')
    gy.addColorStop(Math.max(t1, 1 - 150 / ch), 'rgba(0,0,0,1)')
    gy.addColorStop(1, 'rgba(0,0,0,0)')
    mctx.fillStyle = gy; mctx.fillRect(0, 0, cw, ch)
    mctx.globalCompositeOperation = 'source-over'
  }

  function buildRoutes(L: GridLayout) {
    const g = G, b = L.box, A = L.anchors
    const snap = (v: number) => Math.round(v / g) * g
    const bot = b.y + b.h, right = b.x + b.w
    routes = []; nodes = []
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

    const add = (pts: Pt[], kind: Kind, group: string, alpha: number, anchor?: Anchor) => {
      for (let i = kind === 'leader' ? 1 : 0; i < pts.length; i++) {
        const p = pts[i]
        if (p.y < L.top || p.y > ch - g * 0.4 || p.x < L.allow.x || p.x > cw + g) return
      }
      const cum = [0]
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
      const idx = routes.length
      routes.push({ pts, cum, total: cum[cum.length - 1], delay: (kind === 'leader' ? 0.05 : 0.25) + rnd() * 0.35, kind, group, alpha: kind === 'behind' ? alpha * 1.15 : alpha * 1.25, anchor, hot: 0 })
      const end = pts[pts.length - 1], start = pts[0]
      const endInside = end.x < cw - g * 0.6
      if (kind === 'leader' && endInside) nodes.push({ x: end.x, y: end.y, size: 1, route: idx, next: 5 + rnd() * 9, start: -1, gold: rnd() < 0.6, hot: 0 })
      if (kind === 'route') nodes.push({ x: start.x, y: start.y, size: 0.7, route: idx, next: 1e9, start: -1, gold: false, hot: 0 })
      if (kind === 'behind') nodes.push({ x: start.x, y: start.y, size: 0.5, route: idx, next: 1e9, start: -1, gold: false, hot: 0 })
    }
    const P = (x: number, y: number) => ({ x, y })
    const leader = (a: Anchor | undefined, rest: Pt[], group: string) => { if (a) add([P(a.x, a.y), ...rest], 'leader', group, 0.4, a) }

    if (!L.stacked) {
      const y1 = snap(b.y - 1.2 * g), y2 = snap(b.y - 2.3 * g)
      if (A.s1top) leader(A.s1top, [P(A.s1top.x, y1), P(snap(A.s1top.x - 2.6 * g), y1), P(snap(A.s1top.x - 3.6 * g), y1 - g)], 'top')
      if (A.otop) leader(A.otop, [P(A.otop.x, y2), P(snap(right + 1.4 * g), y2), P(snap(right + 2.4 * g), y2 - g)], 'top')
      if (A.rbar) {
        const xr = snap(A.rbar.x + 1.3 * g), yr = snap(b.y + 0.15 * b.h)
        leader(A.rbar, [P(xr, A.rbar.y), P(xr, yr), P(cw + g, yr)], 'right')
      }
    }
    if (A.s1bot) { const y = snap(bot + 1.6 * g); leader(A.s1bot, [P(A.s1bot.x, y), P(snap(A.s1bot.x + 3.2 * g), y)], 'bottom') }
    if (A.obot) { const y = snap(bot + 2.6 * g); leader(A.obot, [P(A.obot.x, y), P(A.obot.x + g, y + g), P(snap(right + 2.5 * g), y + g)], 'bottom') }
    if (A.s3bot) { const y = snap(bot + 0.8 * g); leader(A.s3bot, [P(A.s3bot.x, y), P(cw + g, y)], 'right') }

    // opacity scale: background grid 5–8% · secondary 10–18% · main routes 25–35% · nodes 45–65% · pulses 75–90%
    const yF = snap(bot + 3.6 * g)
    add([P(snap(b.x + 0.12 * b.w), yF), P(cw + g, yF)], 'route', 'bottom', 0.18)
    if (!L.stacked) {
      const x2 = snap(b.x + 0.58 * b.w)
      add([P(x2, yF), P(x2 + 1.5 * g, yF + 1.5 * g), P(snap(x2 + 4.5 * g), yF + 1.5 * g)], 'route', 'bottom', 0.16)
      const yT = snap(b.y - 3.4 * g)
      add([P(snap(b.x + 0.45 * b.w), yT), P(cw + g, yT)], 'route', 'top', 0.12)
      const xR = snap(right + 3.2 * g)
      if (xR < cw - g) add([P(xR, snap(b.y - 1.4 * g)), P(xR, snap(bot + 2.2 * g))], 'route', 'right', 0.15)
      add([P(snap(b.x + 0.5 * b.w), snap(b.y + 0.22 * b.h)), P(cw + g, snap(b.y + 0.22 * b.h))], 'behind', 'mid', 0.1)
    }
    const ym = snap(b.y + 0.55 * b.h)
    add([P(Math.max(L.allow.x, snap(b.x - 1.2 * g)), ym), P(L.stacked ? cw + g : snap(right + 2.2 * g), ym)], 'behind', 'mid', 0.11)

    // secondary detail: quieter routes with richer geometry (steps, 45° jogs, construction lines)
    if (!L.stacked) {
      const yR = snap(b.y + 0.42 * b.h), xR0 = snap(right + 0.5 * g)
      add([P(xR0, yR), P(xR0 + 1.5 * g, yR), P(xR0 + 2.5 * g, yR - g), P(cw + g, yR - g)], 'route', 'right', 0.17)
      // a thin parallel "bus" under the long lower route
      add([P(snap(b.x + 0.3 * b.w), yF + 6), P(cw + g, yF + 6)], 'behind', 'bottom', 0.1)
      const yB = snap(bot + 5 * g), xB = snap(b.x + 0.28 * b.w)
      add([P(xB, yB), P(xB + 4 * g, yB), P(xB + 5 * g, yB + g)], 'route', 'bottom', 0.13)

      // stepped route in the lower right: up-step then down-step before leaving the frame
      const xs = snap(b.x + 0.55 * b.w), ys = snap(bot + 4.4 * g)
      add([P(xs, ys), P(xs + 1.5 * g, ys), P(xs + 2.5 * g, ys - g), P(xs + 4 * g, ys - g), P(xs + 5 * g, ys), P(cw + g, ys)], 'route', 'bottom', 0.15)
      // above the digits, right half: a chamfered bracket that rises towards the edge
      const xt = snap(b.x + 0.62 * b.w), yt = snap(b.y - 1.2 * g)
      add([P(xt, yt), P(xt + 2 * g, yt), P(xt + 3 * g, yt - g), P(cw + g, yt - g)], 'route', 'top', 0.11)
      // right, below the digits: diagonal drop and a return jog
      const xd = snap(right + 0.6 * g), yd = snap(bot + 1.8 * g)
      add([P(xd, yd), P(xd + g, yd + g), P(xd + 2 * g, yd + g), P(xd + 3 * g, yd), P(cw + g, yd)], 'route', 'right', 0.14)
      // construction lines through the gaps between the digits (behind the particles)
      for (const u of [115 / 360, 245 / 360]) {
        const x = snap(b.x + u * b.w)
        add([P(x, snap(b.y - 0.8 * g)), P(x, snap(bot + 0.8 * g))], 'behind', 'mid', 0.1)
      }

      // third tier of routing around the composition
      const yT2 = snap(b.y - 4.6 * g), xT2 = snap(b.x + 0.2 * b.w)
      add([P(xT2, yT2), P(xT2 + 3 * g, yT2), P(xT2 + 4 * g, yT2 + g), P(xT2 + 7 * g, yT2 + g), P(cw + g, yT2 + g)], 'route', 'top', 0.12)
      const xv = snap(right + 4.6 * g), yv = snap(b.y + 0.2 * b.h)
      if (xv < cw - g) add([P(xv, snap(b.y - 2.2 * g)), P(xv, yv), P(xv + g, yv + g), P(xv + g, snap(b.y + 0.5 * b.h))], 'route', 'right', 0.15)
      // short parallel pair to the right of the last digit
      const yl = snap((A.rbar ? A.rbar.y : b.y + 0.6 * b.h) + g), xl = snap(right + 0.4 * g)
      add([P(xl, yl), P(xl + 2 * g, yl)], 'route', 'right', 0.15)
      add([P(xl, yl + g), P(xl + 3.5 * g, yl + g)], 'route', 'right', 0.15)
      // lower tier: a second stepped route and connectors tying the lower routes together
      const yB2 = snap(bot + 5.8 * g), xB2 = snap(b.x + 0.62 * b.w)
      add([P(xB2, yB2), P(xB2 + 2 * g, yB2), P(xB2 + 3 * g, yB2 - g), P(xB2 + 6 * g, yB2 - g)], 'route', 'bottom', 0.12)
      if (A.s3bot) {
        const xc = snap(A.s3bot.x + 2 * g)
        add([P(xc, snap(bot + 0.8 * g)), P(xc, yF)], 'route', 'bottom', 0.15)
        add([P(xc, yF), P(xc + g, yF + g), P(xc + 2 * g, yF + g)], 'route', 'bottom', 0.14)
      }
    }
    for (const r of routes.slice()) {
      if (r.kind === 'behind') continue
      for (let bi = 1; bi < r.pts.length; bi++) {
        const a = r.pts[bi - 1], c = r.pts[bi]
        if (a.x !== c.x && a.y !== c.y) continue
        const bl = Math.hypot(c.x - a.x, c.y - a.y)
        if (bl < 3 * g) continue
        const horiz = a.y === c.y
        const spots = bl >= 6 * g ? [0.22 + rnd() * 0.18, 0.6 + rnd() * 0.2] : [0.35 + rnd() * 0.3]
        for (const t of spots) {
          const j = horiz ? P(snap(a.x + (c.x - a.x) * t), a.y) : P(a.x, snap(a.y + (c.y - a.y) * t))
          const len = (rnd() < 0.5 ? 1 : 1.5) * g * (rnd() < 0.5 ? 1 : -1)
          const tip = horiz ? P(j.x, j.y + len) : P(j.x + len, j.y)
          const ex = 0.3 * g
          if (tip.x > b.x - ex && tip.x < right + ex && tip.y > b.y - ex && tip.y < bot + ex) continue
          add([tip, j], 'route', r.group, r.group === 'top' ? 0.12 : 0.15)
        }
      }
    }

    const nd = opts.mobile ? 18 : 40
    dust = Array.from({ length: nd }, () => ({
      x: L.allow.x + rnd() * L.allow.w, y: L.allow.y + rnd() * L.allow.h,
      vx: (rnd() - 0.5) * 5, vy: (rnd() - 0.5) * 4,
      r: 0.55 + rnd() * 0.55, a: 0.12 + rnd() * 0.2, ph: rnd() * 6.28,
    }))
  }

  function pointAt(r: Route, d: number): Pt {
    d = Math.max(0, Math.min(r.total, d))
    for (let i = 1; i < r.pts.length; i++) {
      if (d <= r.cum[i]) {
        const f = (d - r.cum[i - 1]) / (r.cum[i] - r.cum[i - 1] || 1)
        return { x: r.pts[i - 1].x + (r.pts[i].x - r.pts[i - 1].x) * f, y: r.pts[i - 1].y + (r.pts[i].y - r.pts[i - 1].y) * f }
      }
    }
    return r.pts[r.pts.length - 1]
  }

  function trace(c: CanvasRenderingContext2D, r: Route, d0: number, d1: number) {
    const a = pointAt(r, d0)
    c.beginPath(); c.moveTo(a.x, a.y)
    for (let i = 1; i < r.pts.length; i++) if (r.cum[i] > d0 && r.cum[i] < d1) c.lineTo(r.pts[i].x, r.pts[i].y)
    const b = pointAt(r, d1)
    c.lineTo(b.x, b.y)
  }

  function distToRoute(r: Route, x: number, y: number) {
    let best = 1e9
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i]
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2))
      best = Math.min(best, Math.hypot(a.x + dx * t - x, a.y + dy * t - y))
    }
    return best
  }

  function resize(L?: GridLayout) {
    dpr = Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.5 : 2)
    cw = canvas.offsetWidth; ch = canvas.offsetHeight
    if (!cw || !ch) return false
    G = cw < 700 ? 36 : 44
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr)
    far = document.createElement('canvas'); base = document.createElement('canvas'); bright = document.createElement('canvas')
    layer(far, dots, 0.1)
    layer(base, lines(0.05, 0.08, 0.03), 0.12)
    layer(bright, lines(0.20, 0.36, 0.08), 0.3)
    tmp.width = tmp.height = Math.round(ILLUM_R * 2 * dpr)
    sweep.width = net.width = canvas.width; sweep.height = net.height = canvas.height
    layout = L || { box: { x: cw * 0.5, y: ch * 0.35, w: cw * 0.4, h: ch * 0.3 }, anchors: {}, allow: { x: 0, y: 0, w: cw, h: ch }, top: 0, stacked: false, focus: { x: cw * 0.69, y: ch * 0.5 } }
    focus = layout.focus
    buildMask(layout)
    buildRoutes(layout)
    return true
  }

  const blit = (c: CanvasRenderingContext2D, img: HTMLCanvasElement, ox: number, oy: number) => c.drawImage(img, -M + ox, -M + oy, cw + 2 * M, ch + 2 * M)

  function spawn(time: number) {
    // the meaningful signal: from a node, along a leader, into a digit — alternating top / bottom / right
    if (time >= nextSignal) {
      const leaders = routes.map((r, i) => ({ r, i })).filter((o) => o.r.kind === 'leader' && o.r.group !== lastGroup)
      const pool = leaders.length ? leaders : routes.map((r, i) => ({ r, i })).filter((o) => o.r.kind === 'leader')
      if (pool.length) {
        const pick = pool[Math.floor(Math.random() * pool.length)]
        lastGroup = pick.r.group
        pulses.push({ r: pick.i, d: pick.r.total, dir: -1, speed: 85 + Math.random() * 35, tail: 90, travelled: 0, signal: true, gain: 1 })
        for (const n of nodes) if (n.route === pick.i) { n.start = time; n.gold = true }
      }
      nextSignal = time + 7 + Math.random() * 3
    }
    // one quiet ambient pulse at most, on a routing line
    if (time >= nextAmbient && !pulses.some((p) => !p.signal)) {
      const pool = routes.map((r, i) => ({ r, i })).filter((o) => o.r.kind === 'route' && o.r.total > 3 * G)
      if (pool.length) {
        const pick = pool[Math.floor(Math.random() * pool.length)]
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
        pulses.push({ r: pick.i, d: dir === 1 ? 0 : pick.r.total, dir, speed: 70 + Math.random() * 40, tail: 70, travelled: 0, signal: false, gain: 0.85 })
      }
      nextAmbient = time + 5 + Math.random() * 3
    }
  }

  function drawNetwork(fr: GridFrame, animate: boolean) {
    const c = nctx
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.globalCompositeOperation = 'source-over'
    c.clearRect(0, 0, cw, ch)
    c.lineCap = 'round'; c.lineJoin = 'round'
    const nx = fr.parX * PAR_NET, ny = fr.parY * PAR_NET
    c.translate(nx, ny)
    const A = fr.awake
    const k = 1 - Math.exp(-fr.dt * 6)
    const hx = fr.ptrX - nx, hy = fr.ptrY - ny

    for (const r of routes) {
      const rv = Math.max(0, Math.min(1, (fr.conn * 1.6 - r.delay) / 0.6))
      if (rv <= 0) continue
      const e = 1 - Math.pow(1 - rv, 3)
      if (animate) {
        const d = fr.ptrS > 0.01 ? distToRoute(r, hx, hy) : 1e9
        r.hot += ((d < HOVER_R ? Math.pow(1 - d / HOVER_R, 2) * fr.ptrS : 0) - r.hot) * k
      }
      trace(c, r, 0, r.total * e)
      c.strokeStyle = `rgba(${STEEL},${(r.alpha + r.hot * 0.26).toFixed(3)})`
      c.lineWidth = 1; c.stroke()
      // small square markers on the bends
      if (r.kind !== 'behind' && rv > 0.95) {
        c.fillStyle = `rgba(164,198,223,${(0.18 + r.alpha + r.hot * 0.3).toFixed(3)})`
        for (let i = 1; i < r.pts.length - 1; i++) c.fillRect(r.pts[i].x - 1.5, r.pts[i].y - 1.5, 3, 3)
      }
    }

    for (const n of nodes) {
      const r = routes[n.route]
      const rv = Math.max(0, Math.min(1, (fr.conn * 1.6 - r.delay) / 0.6))
      if (rv < 0.95) continue
      if (animate) {
        const d = fr.ptrS > 0.01 ? Math.hypot(n.x - hx, n.y - hy) : 1e9
        n.hot += ((d < HOVER_R ? Math.pow(1 - d / HOVER_R, 2) * fr.ptrS : 0) - n.hot) * k
      }
      const rad = 3.4 * n.size
      if (n.hot > 0.02) {
        c.fillStyle = `rgba(164,198,223,${(n.hot * 0.14).toFixed(3)})`
        c.beginPath(); c.arc(n.x, n.y, rad + 7, 0, 6.2832); c.fill()
      }
      c.strokeStyle = `rgba(164,198,223,${(Math.min(0.65, 0.45 + 0.1 * n.size + n.hot * 0.2)).toFixed(3)})`; c.lineWidth = 1
      c.beginPath(); c.arc(n.x, n.y, rad, 0, 6.2832); c.stroke()
      c.fillStyle = `rgba(192,213,229,${(0.5 + 0.15 * n.size).toFixed(3)})`
      c.beginPath(); c.arc(n.x, n.y, 1.1 * Math.max(0.8, n.size), 0, 6.2832); c.fill()
      if (animate && n.size >= 1) {
        if (n.start < 0 && fr.time > n.next) { n.start = fr.time; n.gold = false }
        if (n.start >= 0) {
          const t = (fr.time - n.start) / 2.4
          if (t >= 1) { n.start = -1; n.next = fr.time + 7 + Math.random() * 8 }
          else {
            const col = n.gold ? '215,174,104' : '164,198,223'
            c.strokeStyle = `rgba(${col},${(0.5 * (1 - t) * (1 - t)).toFixed(3)})`
            c.beginPath(); c.arc(n.x, n.y, rad + 12 * (1 - Math.pow(1 - t, 2)), 0, 6.2832); c.stroke()
          }
        }
      }
    }

    if (animate) {
      for (const p of dust) {
        p.x += p.vx * fr.dt; p.y += p.vy * fr.dt
        const al = layout!.allow
        if (p.x < al.x) p.x = al.x + al.w; if (p.x > al.x + al.w) p.x = al.x
        if (p.y < al.y) p.y = al.y + al.h; if (p.y > al.y + al.h) p.y = al.y
        const tw = 0.65 + 0.35 * Math.sin(fr.time * 0.7 + p.ph)
        c.fillStyle = `rgba(192,213,229,${(p.a * tw * A).toFixed(3)})`
        c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.2832); c.fill()
      }

      if (fr.pulses > 0.5) spawn(fr.time)
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i], r = routes[p.r]
        p.d += p.dir * p.speed * fr.dt; p.travelled += p.speed * fr.dt
        if (p.signal && p.d <= 0 && r.anchor) {
          opts.onSignal?.(r.anchor.ux, r.anchor.uy)
          flashes.push({ x: r.pts[0].x, y: r.pts[0].y, t: fr.time })
          pulses.splice(i, 1); continue
        }
        const head = p.d, tail = p.d - p.dir * p.tail
        if ((p.dir === 1 && tail > r.total) || (p.dir === -1 && tail < 0 && !p.signal)) { pulses.splice(i, 1); continue }
        const fade = Math.min(1, p.travelled / 70) * p.gain
        const S = 5
        for (let s = 0; s < S; s++) {
          const a0 = tail + ((head - tail) * s) / S, a1 = tail + ((head - tail) * (s + 1)) / S
          const lo = Math.max(0, Math.min(a0, a1)), hi = Math.min(r.total, Math.max(a0, a1))
          if (hi <= lo) continue
          trace(c, r, lo, hi)
          c.strokeStyle = `rgba(215,174,104,${(Math.pow((s + 1) / S, 1.5) * 0.85 * fade).toFixed(3)})`
          c.lineWidth = 1.4; c.stroke()
        }
        if (head >= 0 && head <= r.total) {
          const h = pointAt(r, head)
          c.fillStyle = `rgba(215,174,104,${(0.16 * fade).toFixed(3)})`; c.beginPath(); c.arc(h.x, h.y, 5, 0, 6.2832); c.fill()
          c.fillStyle = `rgba(245,226,185,${(0.9 * fade).toFixed(3)})`; c.beginPath(); c.arc(h.x, h.y, 1.5, 0, 6.2832); c.fill()
        }
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i], t = (fr.time - f.t) / 1.4
        if (t >= 1) { flashes.splice(i, 1); continue }
        const gr = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, 16)
        gr.addColorStop(0, `rgba(215,174,104,${(0.35 * (1 - t)).toFixed(3)})`); gr.addColorStop(1, 'rgba(215,174,104,0)')
        c.fillStyle = gr; c.beginPath(); c.arc(f.x, f.y, 16, 0, 6.2832); c.fill()
      }
    }

    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.globalCompositeOperation = 'destination-in'
    c.drawImage(mask, 0, 0, cw, ch)
    c.globalCompositeOperation = 'source-over'
  }

  function draw(fr: GridFrame, animate: boolean) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, cw, ch)
    if (!base || !far || !bright) return
    const A = fr.awake
    const gx = fr.parX * PAR_GRID, gy = fr.parY * PAR_GRID

    ctx.globalAlpha = Math.min(1, A * 1.4)
    blit(ctx, far, fr.parX * PAR_FAR, fr.parY * PAR_FAR)
    blit(ctx, base, gx, gy)
    ctx.globalAlpha = 1

    if (A < 0.999) {
      const R = (0.12 + 0.88 * A) * Math.hypot(cw, ch)
      const g = ctx.createRadialGradient(focus.x, focus.y, 0, focus.x, focus.y, R)
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.72, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch)
      ctx.globalCompositeOperation = 'source-over'
    }

    if (animate && A > 0.99) {
      const ph = ((fr.time + SWEEP_PERIOD - 3) % SWEEP_PERIOD) / SWEEP_PERIOD
      if (ph < 0.4) {
        const t = ph / 0.4
        const dx = 0.94, dy = 0.34, span = Math.hypot(cw, ch) * 1.15, w = 200
        const cx = focus.x + dx * (t - 0.5) * span, cy = focus.y + dy * (t - 0.5) * span
        sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        sctx.globalCompositeOperation = 'source-over'
        sctx.clearRect(0, 0, cw, ch)
        blit(sctx, bright, gx, gy)
        sctx.globalCompositeOperation = 'destination-in'
        const g = sctx.createLinearGradient(cx - dx * w, cy - dy * w, cx + dx * w, cy + dy * w)
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)')
        sctx.fillStyle = g; sctx.fillRect(0, 0, cw, ch)
        ctx.globalAlpha = Math.sin(Math.PI * t)
        ctx.drawImage(sweep, 0, 0, cw, ch)
        ctx.globalAlpha = 1
      }
    }

    drawNetwork(fr, animate)
    ctx.globalAlpha = Math.min(1, A * 1.2)
    ctx.drawImage(net, 0, 0, cw, ch)
    ctx.globalAlpha = 1

    // cursor: the grid lines themselves brighten softly around the pointer
    if (animate && fr.ptrS > 0.01) {
      const R = ILLUM_R, px = fr.ptrX, py = fr.ptrY
      const side = Math.round(R * 2 * dpr)
      tctx.setTransform(1, 0, 0, 1, 0, 0)
      tctx.globalCompositeOperation = 'source-over'
      tctx.clearRect(0, 0, side, side)
      tctx.drawImage(bright, (px - R - gx + M) * dpr, (py - R - gy + M) * dpr, side, side, 0, 0, side, side)
      tctx.globalCompositeOperation = 'destination-in'
      const g = tctx.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, side / 2)
      g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(0.55, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)')
      tctx.fillStyle = g; tctx.fillRect(0, 0, side, side)
      tctx.globalCompositeOperation = 'destination-in'
      tctx.drawImage(mask, (px - R) * dpr, (py - R) * dpr, side, side, 0, 0, side, side)
      ctx.globalAlpha = Math.min(1, fr.ptrS) * A
      ctx.drawImage(tmp, px - R, py - R, R * 2, R * 2)
      ctx.globalAlpha = 1
    }
  }

  return { resize, draw }
}
