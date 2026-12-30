import { ShapeUtils, Vector2, Vector3 } from 'three'
import type { City } from '../data/cities'
import { NEAR, type CityData, type Ground, type Point } from './data'
import { landmarksOf } from './landmarks'
import { KIND, LANDMARK, Mesher, rectangle, type Box } from './mesher'

export const hash = (x: number, z: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/** 最小外接矩形（沿某条边取向） */
function boundingBox(ring: Point[]): Box & { area: number } {
  let best: (Box & { area: number }) | null = null
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]
    const angle = Math.atan2(bz - az, bx - ax)
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const u = ring.map(([x, z]) => x * cos + z * sin)
    const v = ring.map(([x, z]) => -x * sin + z * cos)
    const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]
    const area = (u1 - u0) * (v1 - v0)
    if (best && area >= best.area) return
    const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2]
    const wide = u1 - u0 >= v1 - v0
    best = {
      x: cu * cos - cv * sin, z: cu * sin + cv * cos, area,
      angle: wide ? angle : angle + Math.PI / 2,
      long: wide ? u1 - u0 : v1 - v0, short: wide ? v1 - v0 : u1 - u0,
    }
  })
  return best!
}

/** 去掉重复的收尾点，以及几乎在一条直线上的点 */
function tidy(ring: Point[], tolerance: number): Point[] {
  const [first, last] = [ring[0], ring[ring.length - 1]]
  const open = first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring
  const kept: Point[] = []
  open.forEach((p, i) => {
    const a = kept[kept.length - 1] ?? open[open.length - 1]
    const b = open[(i + 1) % open.length]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const off = length < 0.01 ? Infinity : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length
    if (off > tolerance) kept.push(p)
  })
  return kept.length >= 3 ? kept : open
}

const areaOf = (ring: Point[]) => Math.abs(ShapeUtils.area(ring.map(([x, z]) => new Vector2(x, z))))

interface Building {
  rings: Point[][]
  x: number
  z: number
  area: number
  seed: number
  height: number
  lifted: number
  palace: boolean
  distance: number
  score: number
}

export function buildCity({ cover, openness, nearTiles, project }: CityData, city: City, ground: Ground, budget: number) {
  const mesher = new Mesher()
  const [ax, az] = city.accent ? project(city.accent[0], city.accent[1]) : [0, 0]
  const accent = (x: number, z: number) => city.accent !== undefined && Math.hypot(x - ax, z - az) < city.accent[2]
  const [px, pz] = city.palace ? project(city.palace[0], city.palace[1]) : [0, 0]
  const palace = (x: number, z: number) =>
    city.palace !== undefined && Math.abs(x - px) < city.palace[2] && Math.abs(z - pz) < city.palace[3]
  const landmarks = landmarksOf(city, project)
  const [low, high] = city.floors

  const all: Building[] = []
  let estimated = 0
  let tallest = 0
  for (const visit of nearTiles) {
    visit('building', (rings, p, inside) => {
      // hide_3d 是地标的整体外壳，数据里另有分层的细部
      if (!inside || p.hide_3d || rings[0].length < 4) return
      const [outer] = rings
      const [x, z] = [outer.reduce((s, q) => s + q[0], 0) / outer.length, outer.reduce((s, q) => s + q[1], 0) / outer.length]
      if (Math.max(Math.abs(x), Math.abs(z)) > NEAR || landmarks.some((l) => l.covers(x, z))) return
      const area = areaOf(outer)
      const lifted = Number(p.render_min_height) || 0
      let height = Number(p.render_height) || 5
      const known = height !== 5 // 数据里没有高度时一律写成 5 米
      if (area < 25 && height < 60) return
      const random = hash(Math.round(x), Math.round(z))
      const isPalace = palace(x, z)
      if (!known && !lifted) {
        // 占地特别大的多是裙楼、厂房、站房
        height = isPalace ? 6 + Math.min(8, Math.sqrt(area) / 6) : (area > 6000 ? low + Math.floor(random * 2) : low + Math.floor(random * (high - low + 1))) * 3
        estimated++
      }
      tallest = Math.max(tallest, height)
      const distance = Math.hypot(x, z)
      const seed = accent(x, z) || isPalace ? LANDMARK + random * 0.02 : 0.05 + random * 0.9
      const score = ((height * Math.sqrt(area)) / (500 + distance)) * (0.5 + random) * (seed > 0.96 ? 100 : 1)
      all.push({ rings, x, z, area, seed, height, lifted, palace: isPalace, distance, score })
    })
  }

  // 有的城市有几十万栋房子，画不下也看不清：按大小和远近取舍，越远越疏
  all.sort((a, b) => b.score - a.score)
  let drawn = 0
  const towers: number[] = [] // 听城用，每栋楼的数据顺序见 score.ts
  for (const b of all) {
    if (mesher.count > budget) break
    drawn++
    const { seed, height, lifted, area } = b
    const rings = b.rings.map((r) => tidy(r, b.distance > 2000 ? 1.5 : 0.4))
    const [outer] = rings
    const feet = outer.map(([x, z]) => ground(x, z))
    const lowest = Math.min(...feet)
    // 坡地上的楼一半嵌进山里，一半露出地基；分层的细部要共用同一个地面，才不会错位
    const base = lifted ? ground(b.x, b.z) : lowest + (Math.max(...feet) - lowest) * 0.6
    const box = boundingBox(outer)
    const fill = area / box.area
    if (height > 12) towers.push(b.x, b.z, base + height, height, seed > 0.96 && !b.palace ? 1 : 0)
    mesher.size = seed > 0.96 ? 127 : Math.min(127, height + box.short * 0.3, box.short * 1.2)
    const pitched = b.palace
      ? fill > 0.6 && box.short > 5
      : !lifted && height <= 27 && outer.length <= 6 && fill > 0.82 && box.short > 5 && box.short < 32
    mesher.prism(rings, lifted ? base + lifted : lowest - 4, base + height, base, seed, !pitched)
    if (pitched) mesher.hipRoof(box, base + height, box.short * (b.palace ? 0.3 : 0.36), b.palace ? 3 : 1.8, seed, base, b.distance > 1800 && !b.palace)
    else if (height > 40 && area > 260 && !lifted && seed < 0.96) {
      // 楼顶的机房
      const top = { ...box, long: box.long * 0.45, short: box.short * 0.45 }
      mesher.prism([rectangle(top)], base + height, base + height + 5 + seed * 5, base, seed)
    }
  }
  mesher.size = 127
  // 桥：水面越开阔桥面越高，两端自然接到地面；长桥加桥塔和拉索
  const cables: number[] = []
  const deckAt = (x: number, z: number) => Math.max(ground(x, z) + 5, 6 + 52 * openness(x, z) ** 1.5)
  for (const l of landmarks) {
    const from = mesher.count
    l.build({ mesher, ground, deck: deckAt, cables })
    const top = mesher.highest(from)
    if (top) towers.push(top[0], top[2], top[1], Math.max(1, top[1] - ground(top[0], top[2])), 1)
  }
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
  for (const visit of nearTiles) {
    visit('transportation', ([line], p) => {
      if (p.brunnel !== 'bridge' || !/motorway|trunk|primary|secondary|rail|transit/.test(String(p.class))) return
      const points: Point[] = []
      line.slice(1).forEach(([bx, bz], i) => {
        const [ax, az] = line[i]
        const steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 25))
        for (let s = 0; s < steps; s++) points.push([ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps])
      })
      points.push(line[line.length - 1])
      const wet = points.map(([x, z]) => cover(x, z).water > 0.5)
      if (!wet.some(Boolean)) return
      const deck = points.map(([x, z]) => deckAt(x, z))
      const half = p.class === 'rail' || p.class === 'transit' ? 4 : 8
      const seed = 0.96
      points.slice(1).forEach(([bx, bz], i) => {
        const [ax, az] = points[i]
        const length = Math.hypot(bx - ax, bz - az)
        if (length < 0.5) return
        const [ox, oz] = [(-(bz - az) / length) * half, ((bx - ax) / length) * half]
        const [ya, yb] = [deck[i], deck[i + 1]]
        mesher.quad([v(ax - ox, ya, az - oz), v(bx - ox, yb, bz - oz), v(bx + ox, yb, bz + oz), v(ax + ox, ya, az + oz)], KIND.deck, 4, seed, ya, v(0, 1, 0))
        for (const s of [-1, 1])
          mesher.quad([v(ax + ox * s, ya - 4, az + oz * s), v(bx + ox * s, yb - 4, bz + oz * s), v(bx + ox * s, yb, bz + oz * s), v(ax + ox * s, ya, az + oz * s)], KIND.deck, 4, seed, ya, v(ox * s, 0, oz * s))
      })
      const first = wet.indexOf(true)
      const span = (wet.lastIndexOf(true) - first) * 25
      if (span < 280 || half < 8 || landmarks.some((l) => points.some(([x, z]) => l.carries?.(x, z)))) return
      const mast = Math.min(85, span * 0.16)
      for (const t of [0.2, 0.8]) {
        const i = Math.round(first + (span / 25) * t)
        const [x, z] = points[i]
        const [qx, qz] = points[Math.min(points.length - 1, i + 1)]
        const angle = Math.atan2(qz - z, qx - x)
        for (const s of [-1, 1]) {
          const leg: Box = { x: x - Math.sin(angle) * half * s, z: z + Math.cos(angle) * half * s, angle, long: 7, short: 4 }
          mesher.prism([rectangle(leg)], 0, deck[i] + mast, 0, seed)
          for (let k = 2; k <= 8; k += 2)
            for (const direction of [-1, 1]) {
              const j = i + k * direction
              if (!points[j]) continue
              cables.push(leg.x, deck[i] + mast * (0.96 - (8 - k) * 0.047), leg.z, points[j][0] - Math.sin(angle) * half * s, deck[j], points[j][1] + Math.cos(angle) * half * s)
            }
        }
      }
    })
  }

  // 水上的帆船
  for (let i = 0, placed = 0; i < 4000 && placed < 22; i++) {
    const [x, z] = [(hash(i, 1) - 0.5) * NEAR * 1.3, (hash(i, 2) - 0.5) * NEAR * 1.3]
    if ([0, 90, 180, 270].some((a) => cover(x + Math.cos(a) * 90, z + Math.sin(a) * 90).water < 0.9)) continue
    placed++
    const angle = hash(i, 3) * Math.PI
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const y = ground(x, z)
    const at = (u: number, h: number, w: number) => v(x + u * c - w * s, y + h, z + u * s + w * c)
    const out = (w: number) => at(0, 0, w).sub(at(0, 0, 0))
    const seed = 0.1 + hash(i, 4) * 0.8
    mesher.quad([at(-20, 5, -4), at(20, 5, -4), at(20, 5, 4), at(-20, 5, 4)], KIND.boat, 0, seed, y + 5, v(0, 1, 0))
    for (const w of [-4, 4]) mesher.quad([at(-14, 0.5, w * 0.6), at(14, 0.5, w * 0.6), at(20, 5, w), at(-20, 5, w)], KIND.boat, 0, seed, y + 5, out(w))
    mesher.quad([at(-9, 8, 0), at(8, 8, 1), at(5, 38, 1), at(-5, 38, 0)], KIND.boat, 30, seed, y, out(1))
  }

  return {
    ...mesher.finish(),
    cables: new Float32Array(cables),
    towers: new Float32Array(towers),
    rest: all.slice(drawn).map((b) => b.rings[0]),
    stats: { count: all.length, drawn, estimated: all.length ? estimated / all.length : 0, tallest },
  }
}

export type Stats = ReturnType<typeof buildCity>['stats']
