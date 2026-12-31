import { deckOf, hash } from './buildings'
import { NEAR, smooth, type CityData, type Ground, type Point } from './data'

// 画里会动的东西走哪条路：船、车灯、炊烟、飞鸟。在后台线程里算好，动起来是 living.ts 的事

/** 每条航线存多少个点，每个点四个数：x、水面高度、z、帆落下多少 */
export const STOPS = 128

const ROAD = /^(motorway|trunk|primary|secondary)$/
const BUSY: Record<string, number> = { motorway: 0.95, trunk: 0.85, primary: 0.65, secondary: 0.4 }

function blend(path: Point[], times: number, closed: boolean): Point[] {
  for (let pass = 0; pass < times; pass++)
    path = path.map((p, i) => {
      if (!closed && (i === 0 || i === path.length - 1)) return p
      const [a, b] = [path[(i || path.length) - 1], path[(i + 1) % path.length]]
      return [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4]
    })
  return path
}

/** 把首尾相接的一圈重新等距取点 */
function evenly(loop: Point[], count: number) {
  const ends = [0]
  loop.forEach(([x, z], i) => {
    const [nx, nz] = loop[(i + 1) % loop.length]
    ends.push(ends[i] + Math.hypot(nx - x, nz - z))
  })
  const length = ends[loop.length]
  let k = 0
  const points = Array.from({ length: count }, (_, n): Point => {
    const at = (n / count) * length
    while (ends[k + 1] < at) k++
    const t = (at - ends[k]) / (ends[k + 1] - ends[k] || 1)
    const [a, b] = [loop[k], loop[(k + 1) % loop.length]]
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  })
  return { points, length }
}

/** 航线：顺着水道往两头探路，去时靠一边，回来靠另一边 */
function sail({ cover }: CityData, ground: Ground, bridges: Point[], limit: number) {
  const wet = (x: number, z: number) => cover(x, z).water > 0.6
  const clear = (x: number, z: number, r: number) => {
    if (!wet(x, z)) return false
    for (let a = 0; a < 8; a++) if (!wet(x + Math.cos((a * Math.PI) / 4) * r, z + Math.sin((a * Math.PI) / 4) * r)) return false
    return true
  }
  const starts: Point[] = []
  const routes: number[] = []
  const boats: number[] = [] // 每条船：航线多长、船有多大
  /** 从 (x, z) 出发，一步步挑前面最开阔、转弯最小的方向 */
  const explore = ([x, z]: Point, heading: number, room: number) => {
    const step = Math.max(24, room * 0.7)
    const path: Point[] = []
    for (let travelled = 0; travelled < 1900; travelled += step) {
      let [best, chosen] = [0, 0]
      for (const bend of [0, 0.2, -0.2, 0.42, -0.42, 0.7, -0.7]) {
        let ahead = 0
        while (ahead < 4 && clear(x + Math.cos(heading + bend) * step * (ahead + 1), z + Math.sin(heading + bend) * step * (ahead + 1), room)) ahead++
        const score = ahead && ahead - Math.abs(bend) * 0.8
        if (score > best) [best, chosen] = [score, bend]
      }
      if (best === 0) break
      heading += chosen
      x += Math.cos(heading) * step
      z += Math.sin(heading) * step
      path.push([x, z])
    }
    return path
  }
  // 先在宽阔的江面上放大船，再在窄河里放小船
  for (const [room, tries, most, apart] of [[70, 5000, limit * 0.7, 420], [17, 9000, limit, 260]])
    for (let i = 0; i < tries && starts.length < most; i++) {
      const start: Point = [(hash(i, room) - 0.5) * NEAR * 1.8, (hash(i, room + 1) - 0.5) * NEAR * 1.8]
      if (!clear(...start, room) || starts.some(([x, z]) => Math.hypot(x - start[0], z - start[1]) < apart)) continue
      const reaches = Array.from({ length: 12 }, (_, k) => {
        const a = (k * Math.PI) / 12 + hash(i, 3) * 0.2
        let n = 0
        for (const s of [1, -1]) for (let d = 1; d < 12 && clear(start[0] + Math.cos(a) * d * room * s, start[1] + Math.sin(a) * d * room * s, room); d++) n++
        return { a, n }
      })
      const { a } = reaches.sort((p, q) => q.n - p.n)[0]
      const line = blend([...explore(start, a + Math.PI, room).reverse(), start, ...explore(start, a, room)], 3, false)
      if (line.length < 6) continue
      const lane = Math.min(34, room * 0.42)
      const shifted = (side: number) =>
        line.map(([x, z], k): Point => {
          const [p, q] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]]
          const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
          return [x - ((q[1] - p[1]) / length) * lane * side, z + ((q[0] - p[0]) / length) * lane * side]
        })
      const { points, length } = evenly(blend([...shifted(1), ...shifted(-1).reverse()], 1, true), STOPS)
      starts.push(start)
      boats.push(length, room > 50 ? 0.8 + hash(i, 4) * 0.35 : 0.4 + hash(i, 4) * 0.12)
      for (const [x, z] of points) {
        const near = bridges.reduce((d, [bx, bz]) => Math.min(d, Math.hypot(bx - x, bz - z)), 999)
        routes.push(x, ground(x, z), z, smooth(120, 55, near))
      }
    }
  return { routes: new Float32Array(routes), boats: new Float32Array(boats) }
}

/** 车灯走的路：一条条贴着地面的带子。road 依次为：沿路长度、左右、路的方向、繁忙程度（单行道加一） */
function drive({ nearTiles, cover }: CityData, ground: Ground, deck: Ground, limit: number) {
  const roads: { line: Point[]; busy: number; oneway: boolean; bridge: boolean; far: number }[] = []
  for (const visit of nearTiles)
    visit('transportation', ([line], p) => {
      const kind = String(p.class)
      if (!ROAD.test(kind) || p.brunnel === 'tunnel') return
      const middle = line[line.length >> 1]
      const far = Math.hypot(...middle) / BUSY[kind]
      const oneway = Number(p.oneway) || 0
      roads.push({ line: oneway < 0 ? [...line].reverse() : line, busy: BUSY[kind], oneway: oneway !== 0, bridge: p.brunnel === 'bridge', far })
    })
  roads.sort((a, b) => a.far - b.far)
  const [position, road, index]: number[][] = [[], [], []]
  for (const { line, busy, oneway, bridge } of roads) {
    if (index.length / 6 > limit) break
    const points: Point[] = []
    line.slice(1).forEach(([bx, bz], i) => {
      const [ax, az] = line[i]
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 35))
      for (let s = 0; s < steps; s++) points.push([ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps])
    })
    points.push(line[line.length - 1])
    const raised = bridge && points.some(([x, z]) => cover(x, z).water > 0.5)
    let along = hash(...line[0]) * 900
    points.forEach(([x, z], i) => {
      const [p, q] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
      if (i) along += Math.hypot(x - p[0], z - p[1])
      const y = raised ? deck(x, z) + 1.5 : ground(x, z) + 3
      const first = position.length / 3
      for (const side of [-1, 1]) {
        position.push(x, y, z)
        road.push(along, side, Math.atan2(q[1] - p[1], q[0] - p[0]), busy + (oneway ? 1 : 0))
      }
      if (i) index.push(first - 2, first - 1, first, first, first - 1, first + 1)
    })
  }
  return { position: new Float32Array(position), road: new Float32Array(road), index: new Uint32Array(index) }
}

/** 炊烟：每个街区挑一家 */
function kindle(roofs: number[], limit: number) {
  const taken = new Map<string, number>()
  for (let i = 0; i < roofs.length; i += 3) {
    const key = `${Math.floor(roofs[i] / 300)} ${Math.floor(roofs[i + 2] / 300)}`
    const rival = taken.get(key)
    if (rival === undefined || hash(roofs[i], roofs[i + 2]) > hash(roofs[rival], roofs[rival + 2])) taken.set(key, i)
  }
  const near = [...taken.values()].sort((a, b) => Math.hypot(roofs[a], roofs[a + 2]) - Math.hypot(roofs[b], roofs[b + 2]))
  return new Float32Array(near.slice(0, limit).flatMap((i) => [roofs[i], roofs[i + 1], roofs[i + 2], hash(i, 9)]))
}

export function bringLife(data: CityData, ground: Ground, roofs: number[], modest: boolean) {
  const deck = deckOf(data, ground)
  const bridges: Point[] = []
  for (const visit of data.nearTiles)
    visit('transportation', ([line], p) => {
      if (p.brunnel !== 'bridge') return
      line.slice(1).forEach(([bx, bz], i) => {
        const [ax, az] = line[i]
        const steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 40))
        for (let s = 0; s <= steps; s++) {
          const [x, z] = [ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps]
          if (data.cover(x, z).water > 0.5) bridges.push([x, z])
        }
      })
    })
  const { routes, boats } = sail(data, ground, bridges, modest ? 20 : 32)
  // 鸥鹭绕着船盘旋；大雁在城上空排成人字
  const flocks: number[] = []
  for (let i = 0; i < Math.min(5, boats.length / 2); i++) {
    const k = i * STOPS * 4 + STOPS
    flocks.push(routes[k], routes[k + 1] + 45 + i * 14, routes[k + 2], 1)
  }
  for (let i = 0; i < 4; i++) {
    const [x, z] = [(hash(i, 21) - 0.5) * 5200, (hash(i, 22) - 0.5) * 3600]
    flocks.push(x, Math.max(ground(x, z), ground(0, 0)) + 330 + i * 45, z, 0)
  }
  return { routes, boats, flocks: new Float32Array(flocks), smoke: kindle(roofs, modest ? 40 : 90), traffic: drive(data, ground, deck, modest ? 12_000 : 32_000) }
}

export type Life = ReturnType<typeof bringLife>
