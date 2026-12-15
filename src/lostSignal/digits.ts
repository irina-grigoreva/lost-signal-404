// Geometry of the "404" composition: clean vector digits sampled into a structured,
// layered particle field (hex lattice faces, contour particles, extruded side walls).

export const FIELD_W = 360
export const FIELD_H = 150
export const FIELD_D = 38
export const STRIDE = 10 // pos3, start3, seed, kind, layer, size
export const LINE_STRIDE = 4 // x, y, z, alpha

export interface Field {
  data: Float32Array
  count: number
  lines: Float32Array
  lineVerts: number
}

type Ring = number[]

const DW = 100
const GAP = 30

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function stadium(x: number, y: number, w: number, h: number): Ring {
  const r = w / 2
  const out: Ring = []
  const N = 32
  for (let i = 0; i <= N; i++) { const a = Math.PI + (Math.PI * i) / N; out.push(x + r + r * Math.cos(a), y + r + r * Math.sin(a)) }
  for (let i = 0; i <= N; i++) { const a = (Math.PI * i) / N; out.push(x + r + r * Math.cos(a), y + h - r + r * Math.sin(a)) }
  return out
}

const OUTER4: Ring = [60, 0, 84, 0, 84, 92, 100, 92, 100, 116, 84, 116, 84, 150, 60, 150, 60, 116, 0, 116, 0, 92]
const HOLE4: Ring = [28.6, 92, 60, 43.8, 60, 92]

function buildRings(): Ring[] {
  const rings: Ring[] = []
  for (let d = 0; d < 3; d++) {
    const ox = d * (DW + GAP)
    if (d === 1) {
      rings.push(stadium(ox, 0, DW, FIELD_H))
      rings.push(stadium(ox + 24, 24, DW - 48, FIELD_H - 48))
    } else {
      rings.push(OUTER4.map((v, i) => (i % 2 === 0 ? v + ox : v)))
      rings.push(HOLE4.map((v, i) => (i % 2 === 0 ? v + ox : v)))
    }
  }
  return rings
}

function inside(rings: Ring[], x: number, y: number) {
  let c = false
  for (const ring of rings) {
    const n = ring.length / 2
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[2 * i], yi = ring[2 * i + 1], xj = ring[2 * j], yj = ring[2 * j + 1]
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
    }
  }
  return c
}

function edgeDist(rings: Ring[], x: number, y: number) {
  let best = 1e9
  for (const ring of rings) {
    const n = ring.length / 2
    for (let i = 0; i < n; i++) {
      const ax = ring[2 * i], ay = ring[2 * i + 1]
      const k = (i + 1) % n
      const bx = ring[2 * k], by = ring[2 * k + 1]
      const dx = bx - ax, dy = by - ay
      const l2 = dx * dx + dy * dy || 1
      let t = ((x - ax) * dx + (y - ay) * dy) / l2
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const px = ax + dx * t - x, py = ay + dy * t - y
      const d2 = px * px + py * py
      if (d2 < best) best = d2
    }
  }
  return Math.sqrt(best)
}

function sampleRing(ring: Ring, spacing: number, cb: (x: number, y: number) => void) {
  const n = ring.length / 2
  let need = spacing * 0.5
  for (let i = 0; i < n; i++) {
    const ax = ring[2 * i], ay = ring[2 * i + 1]
    const k = (i + 1) % n
    const dx = ring[2 * k] - ax, dy = ring[2 * k + 1] - ay
    const len = Math.hypot(dx, dy)
    let pos = need
    while (pos <= len) { cb(ax + (dx * pos) / len, ay + (dy * pos) / len); pos += spacing }
    need = pos - len
  }
}

export function buildField(spacing: number): Field {
  const rnd = mulberry32(404)
  const rings = buildRings()
  const items: number[] = []

  const push = (x: number, y: number, z: number, kind: number, layer: number, size: number) => {
    const lane = Math.floor(rnd() * 11) - 5
    const sx = Math.min(x + 20 + Math.pow(rnd(), 1.4) * 170, FIELD_W + 50)
    const sy = y + lane * 13 + (rnd() - 0.5) * 5
    const sz = z + (rnd() - 0.5) * 90
    items.push(x, y, z, sx, sy, sz, rnd(), kind, layer, size)
  }

  const lattice = (z: number, layer: number, dens: number, ox: number, oy: number, size: number, square = false) => {
    const s = (spacing / Math.sqrt(dens)) * (square ? 1.07 : 1)
    const rowH = square ? s : s * 0.866
    const jit = square ? 0 : 0.1
    for (let j = 0; oy * s + j * rowH <= FIELD_H; j++) {
      const y = oy * s + j * rowH
      const x0 = ox * s + (!square && j & 1 ? s / 2 : 0)
      for (let x = x0; x <= FIELD_W; x += s) {
        const jx = x + (rnd() - 0.5) * s * jit
        const jy = y + (rnd() - 0.5) * s * jit
        if (!inside(rings, jx, jy)) continue
        const d = edgeDist(rings, jx, jy)
        if (d < s * 0.2) continue
        // halftone: big dots along the core of each stroke, shrinking and thinning out towards its edges
        const t = Math.min(1, d / 8)
        const sm = t * t * (3 - 2 * t)
        if (rnd() > 0.88 + 0.12 * sm) continue
        // kind in [0, 0.4]: how close to the edge (the shader dims it softly)
        push(jx, jy, z, 0.4 * (1 - sm), layer, size * (0.5 + 1.1 * sm))
      }
    }
  }

  lattice(0, 0, 1, 0.5, 0.5, 1.0, true)
  lattice(-FIELD_D * 0.34, 0.34, 0.24, 0.31, 0.17, 0.9)
  lattice(-FIELD_D * 0.68, 0.68, 0.18, 0.62, 0.5, 0.86)
  lattice(-FIELD_D, 1, 0.36, 0.12, 0.77, 0.84)

  // the silhouette is carried by the cloud itself; this sparse, jittered rim only keeps the edge from going ragged
  for (const ring of rings) {
    sampleRing(ring, spacing * 1.1, (x, y) => {
      if (rnd() < 0.25) return
      push(x + (rnd() - 0.5) * spacing * 0.24, y + (rnd() - 0.5) * spacing * 0.24, 0, 1, 0, 0.7)
    })
    // a few strays just outside the silhouette (about 2–5 px on screen)
    sampleRing(ring, spacing * 5.0, (x, y) => {
      const a = rnd() * 6.283, r = spacing * (0.3 + rnd() * 0.5)
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r
      if (!inside(rings, px, py)) push(px, py, 0, 1, 0, 0.5)
    })
  }
  for (let i = 1; i <= 3; i++) {
    const sp = i < 3 ? spacing * 1.45 : spacing * 1.1
    for (const ring of rings) sampleRing(ring, sp, (x, y) => push(x, y, -(FIELD_D * i) / 3, 2, i / 3, 0.7))
  }

  const count = items.length / STRIDE
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t }
  const data = new Float32Array(count * STRIDE)
  for (let i = 0; i < count; i++) {
    const src = order[i] * STRIDE
    for (let k = 0; k < STRIDE; k++) data[i * STRIDE + k] = items[src + k]
  }

  const lv: number[] = []
  for (const ring of rings) {
    const n = ring.length / 2
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      lv.push(ring[2 * i], ring[2 * i + 1], 0, 1, ring[2 * k], ring[2 * k + 1], 0, 1)
      lv.push(ring[2 * i], ring[2 * i + 1], -FIELD_D, 0.16, ring[2 * k], ring[2 * k + 1], -FIELD_D, 0.16)
    }
  }
  return { data, count, lines: new Float32Array(lv), lineVerts: lv.length / LINE_STRIDE }
}
