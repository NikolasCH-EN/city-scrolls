import { Vector3 } from 'three'
import type { CityData, Point } from './data'
import type { Landmark, Site } from './landmarks'
import { KIND, LANDMARK, rectangle, type Box } from './mesher'

// 各城一眼能认出的建筑。位置和朝向按 OpenStreetMap 核对，高度取公开数据；
// 个头小的按画里的习惯略微放大。坐标系：u 沿朝向，v 与它垂直，h 向上，单位米。

type LngLat = [lng: number, lat: number]

// 种子决定着色器里用哪一种淡彩
const RED = LANDMARK
const WHITE = 0.3
const OCHRE = 0.2
const GREEN = 0.1
const BLUE = 0.12

interface Easel extends Site {
  base: number
  at: (u: number, h: number, v: number) => Vector3
  block: (u: number, v: number, long: number, short: number, from: number, to: number, seed: number) => void
  roof: (u: number, v: number, long: number, short: number, h: number, rise: number, over: number, seed: number) => void
}

/** clear 是清空原有建筑的半径，0 表示画在原有建筑之上 */
const monument =
  (where: LngLat, degrees: number, clear: number, scale: number, draw: (e: Easel) => void) =>
  (project: CityData['project']): Landmark => {
    const [x, z] = project(...where)
    const angle = (degrees * Math.PI) / 180
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    return {
      covers: (px, pz) => Math.hypot(px - x, pz - z) < clear,
      build(site) {
        const base = site.ground(x, z)
        const at = (u: number, h: number, v: number) => new Vector3(x + (u * cos - v * sin) * scale, base + h * scale, z + (u * sin + v * cos) * scale)
        const box = (u: number, v: number, long: number, short: number): Box => {
          const p = at(u, 0, v)
          return { x: p.x, z: p.z, angle, long: long * scale, short: short * scale }
        }
        draw({
          ...site, base, at,
          block: (u, v, long, short, from, to, seed) => site.mesher.prism([rectangle(box(u, v, long, short))], base + from * scale - (from ? 0 : 6), base + to * scale, base, seed),
          roof: (u, v, long, short, h, rise, over, seed) => {
            const b = box(u, v, Math.max(long, short), Math.min(long, short))
            if (short > long) b.angle += Math.PI / 2
            site.mesher.hipRoof(b, base + h * scale, rise * scale, over * scale, seed, base)
          },
        })
      },
    }
  }

/** 旋转体：由下到上给出每个高度的半径。穹顶、塔身、尖顶都用它 */
function lathe({ mesher, at, base }: Easel, profile: [h: number, r: number][], seed: number, { u = 0, v = 0, sides = 24, turn = 0, flat = 1, kind = KIND.wall } = {}) {
  const height = profile[profile.length - 1][0]
  const spot = (i: number, [h, r]: [number, number]) => {
    const a = ((i + turn) / sides) * Math.PI * 2
    return at(u + Math.cos(a) * r, h, v + Math.sin(a) * r * flat)
  }
  const axis = at(u, 0, v)
  for (let k = 0; k < profile.length; k++)
    for (let i = 0; i < sides; i++) {
      const [ring, next] = [profile[k], profile[k + 1]]
      const [a, b] = [spot(i, ring), spot(i + 1, ring)]
      if (next) {
        const out = a.clone().add(b).multiplyScalar(0.5).sub(axis).setY(0)
        if (Math.abs(next[0] - ring[0]) < 0.01) out.set(0, next[1] < ring[1] ? 1 : -1, 0)
        mesher.quad([a, b, spot(i + 1, next), spot(i, next)], kind, height, seed, base, out)
      } else if (ring[1] > 1) {
        const top = at(u, ring[0], v)
        mesher.quad([a, b, top, top], kind === KIND.wall ? KIND.flat : kind, height, seed, base, new Vector3(0, 1, 0))
      }
    }
}

/** 两点之间的方杆 */
function beam({ mesher, base }: Site & { base: number }, p: Vector3, q: Vector3, width: number, seed: number) {
  const along = q.clone().sub(p).normalize()
  const side = new Vector3(-along.z, 0, along.x)
  if (side.lengthSq() < 0.01) side.set(1, 0, 0)
  side.normalize()
  const up = new Vector3().crossVectors(side, along).normalize()
  for (const [out, across] of [[side, up], [up, side]])
    for (const s of [-1, 1]) {
      const [o, w] = [out.clone().multiplyScalar((s * width) / 2), across.clone().multiplyScalar(width / 2)]
      const corner = (e: Vector3, t: number) => e.clone().add(o).addScaledVector(w, t)
      mesher.quad([corner(p, -1), corner(q, -1), corner(q, 1), corner(p, 1)], KIND.wall, 60, seed, base, out.clone().multiplyScalar(s))
    }
}

/** 竖立的圆环 */
function hoop({ mesher, at, base }: Easel, middle: number, ru: number, rh: number, thick: number, seed: number, kind = KIND.wall) {
  const SIDES = 40
  const spot = (i: number, r: number, v: number) => {
    const a = (i / SIDES) * Math.PI * 2
    return at(Math.cos(a) * (ru + r), middle + Math.sin(a) * (rh + r), v)
  }
  const half = thick / 2
  const zero = at(0, 0, 0)
  for (let i = 0; i < SIDES; i++) {
    const out = spot(i + 0.5, 1, 0).sub(spot(i + 0.5, 0, 0))
    for (const s of [-1, 1]) {
      mesher.quad([spot(i, s * half, -half), spot(i + 1, s * half, -half), spot(i + 1, s * half, half), spot(i, s * half, half)], kind, 90, seed, base, out.clone().multiplyScalar(s))
      mesher.quad([spot(i, -half, s * half), spot(i + 1, -half, s * half), spot(i + 1, half, s * half), spot(i, half, s * half)], kind, 90, seed, base, at(0, 0, s).sub(zero))
    }
  }
}

const line = (cables: number[], p: Vector3, q: Vector3) => cables.push(p.x, p.y, p.z, q.x, q.y, q.z)

/** 摩天轮 */
function wheel(e: Easel, radius: number, hub: number, seed: number, legs: number[] = [-1, 1]) {
  hoop(e, hub, radius, radius, radius * 0.05, seed)
  const middle = e.at(0, hub, 0)
  const PODS = 28
  for (let i = 0; i < PODS; i++) {
    const a = (i / PODS) * Math.PI * 2
    const rim = (r: number) => e.at(Math.cos(a) * r, hub + Math.sin(a) * r, 0)
    line(e.cables, middle, rim(radius))
    beam(e, rim(radius * 1.03), rim(radius * 1.11), radius * 0.07, WHITE)
  }
  for (const side of legs) for (const u of [-1, 1]) beam(e, e.at(u * radius * 0.45, -4, side * radius * 0.4), e.at(0, hub, side * radius * 0.06), radius * 0.06, seed)
}

/** 重檐：每层是一圈墙加一重屋顶 */
function eaves(e: Easel, seed: number, tiers: [long: number, short: number, wall: number, rise: number, over: number][], from = 0, u = 0, v = 0) {
  let h = from
  for (const [long, short, wall, rise, over] of tiers) {
    e.block(u, v, long, short, h, h + wall, seed)
    e.roof(u, v, long, short, h + wall, rise, over, seed)
    h += wall + rise * 0.5
  }
  return h
}
const pagoda = (height: number): Parameters<typeof eaves>[2] =>
  [1, 0.93, 0.86, 0.79, 0.72].map((s, i) => [height * 0.17 * s, height * 0.17 * s, height * 0.1, height * (i === 4 ? 0.12 : 0.07), height * 0.075 * s])

/** 曲面屋顶。shape 给出每处的高度，p、q 从 -1 到 1 */
function canopy({ mesher, at, base }: Easel, long: number, short: number, shape: (p: number, q: number) => number, seed: number, kind: number, u = 0) {
  const [N, M] = [24, 6]
  const spot = (i: number, j: number) => {
    const [p, q] = [(i / N) * 2 - 1, (j / M) * 2 - 1]
    return at(u + (p * long) / 2, shape(p, q), (q * short) / 2)
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) mesher.quad([spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)], kind, 30, seed, base, new Vector3(0, 1, 0))
}

/** 长江索道：两岸塔架之间的缆绳，挂着两只红轿厢 */
const cableway = (from: LngLat, to: LngLat) => (project: CityData['project']): Landmark => {
  const [a, b] = [project(...from), project(...to)]
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const feet = ([[a, 0], [b, 0]] as [Point, number][]).map(([p]) => p)
  return {
    covers: (x, z) => feet.some((p) => Math.hypot(x - p[0], z - p[1]) < 28),
    build(site) {
      const [ya, yb] = [Math.max(70, site.ground(...a) + 42), Math.max(70, site.ground(...b) + 42)]
      const at = (t: number, side: number, drop = 0) =>
        new Vector3(a[0] + (b[0] - a[0]) * t - Math.sin(angle) * side, ya + (yb - ya) * t - 26 * 4 * t * (1 - t) - drop, a[1] + (b[1] - a[1]) * t + Math.cos(angle) * side)
      const STEPS = 40
      for (const side of [-9, 9])
        for (const rope of [0, 2.5]) for (let i = 0; i < STEPS; i++) line(site.cables, at(i / STEPS, side, rope), at((i + 1) / STEPS, side, rope))
      for (const [[x, z], y] of [[a, ya], [b, yb]] as const) {
        const ground = site.ground(x, z)
        site.mesher.prism([rectangle({ x, z, angle, long: 26, short: 30 })], ground - 8, y - 6, ground, OCHRE)
        site.mesher.hipRoof({ x, z, angle: angle + Math.PI / 2, long: 30, short: 26 }, y - 6 + 9, 6, 3, OCHRE, ground)
        for (const s of [-1, 1]) for (const w of [-1, 1]) beam({ ...site, base: ground }, new Vector3(x + Math.cos(angle) * s * 11 - Math.sin(angle) * w * 13, y - 6, z + Math.sin(angle) * s * 11 + Math.cos(angle) * w * 13), new Vector3(x + Math.cos(angle) * s * 11 - Math.sin(angle) * w * 13, y + 3, z + Math.sin(angle) * s * 11 + Math.cos(angle) * w * 13), 3, OCHRE)
      }
      for (const [t, side] of [[0.36, -9], [0.64, 9]]) {
        const hook = at(t, side)
        const box: Box = { x: hook.x, z: hook.z, angle, long: 20, short: 11 }
        line(site.cables, hook, hook.clone().setY(hook.y - 8))
        site.mesher.prism([rectangle(box)], hook.y - 20, hook.y - 8, hook.y - 20, RED)
      }
    },
  }
}

/** 李子坝：轻轨从居民楼的中间穿过去 */
const LIZIBA: LngLat = [106.53394, 29.55563]
const TRACK: LngLat[] = [
  [106.5273, 29.55191], [106.52881, 29.55267], [106.5298, 29.55315], [106.53066, 29.55338], [106.5317, 29.55368], [106.53221, 29.55397], [106.53277, 29.5545], [106.53347, 29.55526],
  [106.53431, 29.55607], [106.53508, 29.55697], [106.53589, 29.55789], [106.5364, 29.55864], [106.53717, 29.55993], [106.53827, 29.56237], [106.53885, 29.56348],
]
const liziba = (project: CityData['project']): Landmark => {
  const LEVEL = 26
  return monument(LIZIBA, 130, 60, 1, (e) => {
    e.block(0, 0, 100, 34, 0, LEVEL - 3, OCHRE)
    for (const v of [-14.5, 14.5]) e.block(0, v, 100, 5, LEVEL - 3, LEVEL + 11, OCHRE)
    e.block(0, 0, 100, 34, LEVEL + 11, 78, OCHRE)
    e.block(18, 0, 14, 12, 78, 84, OCHRE)
    // 把轨道补成每 20 米一段，沿线立柱
    const path: Vector3[] = []
    TRACK.slice(1).forEach((to, i) => {
      const [a, b] = [project(...TRACK[i]), project(...to)]
      const steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20))
      for (let k = 0; k < steps; k++) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
        path.push(new Vector3(x, Math.max(e.base + LEVEL, e.ground(x, z) + 8), z))
      }
    })
    const inside = (p: Vector3) => p.distanceTo(e.at(0, LEVEL, 0)) < 48
    path.slice(1).forEach((q, i) => {
      const p = path[i]
      beam(e, p, q, 5, WHITE)
      if (i % 2 === 0 && !inside(p)) beam(e, p.clone().setY(e.ground(p.x, p.z) - 5), p, 4, WHITE)
    })
    // 刚从楼里出来的列车
    const exit = path.findIndex(inside)
    const lift = new Vector3(0, 6.5, 0)
    for (let i = Math.max(1, exit - 4); i <= exit + 1; i++) beam(e, path[i - 1].clone().add(lift), path[i].clone().lerp(path[i - 1], 0.06).add(lift), 8, RED)
  })(project)
}

/** 中银大厦：四个三角形的柱体，一个比一个高 */
const bankOfChina = monument([114.16157, 22.27927], 16, 40, 1, (e) => {
  const corners: Point[] = [[-26, -26], [26, -26], [26, 26], [-26, 26]]
  const flat = (u: number, v: number): Point => {
    const p = e.at(u, 0, v)
    return [p.x, p.z]
  }
  ;[190, 128, 250, 315].forEach((top, i) => {
    const [a, b] = [corners[i], corners[(i + 1) % 4]]
    e.mesher.prism([[flat(0, 0), flat(...a), flat(...b)]], e.base - 6, e.base + top, e.base, BLUE)
    // 外墙上的大交叉
    for (let h = 0; h + 60 <= top; h += 62) {
      const out = 1.02
      beam(e, e.at(a[0] * out, h, a[1] * out), e.at(b[0] * out, h + 62, b[1] * out), 2.6, WHITE)
      beam(e, e.at(b[0] * out, h, b[1] * out), e.at(a[0] * out, h + 62, a[1] * out), 2.6, WHITE)
    }
  })
  for (const v of [-4, 4]) lathe(e, [[250, 1.4], [367, 0.5]], WHITE, { u: -8, v, sides: 6 })
})

/** 金门大桥在近景范围之外，桥面和引桥自己画 */
const goldenGate = (suspension: Suspension) => (project: CityData['project']): Landmark => {
  const [start, south, north, end]: LngLat[] = [[-122.47657, 37.80805], [-122.4778, 37.8141], [-122.4793, 37.8256], [-122.47966, 37.82952]]
  const DECK = 72
  const bridge = suspension(start, [[...south, 227], [...north, 227]], end)(project)
  const path = [start, south, north, end].map((p) => project(...p))
  return {
    ...bridge,
    build(site) {
      bridge.build({ ...site, deck: () => DECK })
      path.slice(1).forEach(([bx, bz], i) => {
        const [ax, az] = path[i]
        for (const side of [-8, 8]) {
          const length = Math.hypot(bx - ax, bz - az)
          const [ox, oz] = [(-(bz - az) / length) * side, ((bx - ax) / length) * side]
          beam({ ...site, base: 0 }, new Vector3(ax + ox, DECK - 6, az + oz), new Vector3(bx + ox, DECK - 6, bz + oz), 14, RED)
        }
      })
    },
  }
}
export type Suspension = (start: LngLat, towers: [...LngLat, height: number][], end: LngLat) => (project: CityData['project']) => Landmark

const shell = { kind: KIND.shell }
const supertrees: Point[] = [[0, 0], [34, 12], [-30, 20], [12, 40], [-14, -36], [38, -28], [-48, -14], [-6, 70], [60, 40], [-62, 36], [22, -66], [66, -2]]

export const monumentsWith = (suspension: Suspension): Record<string, ((project: CityData['project']) => Landmark)[]> => ({
  重庆: [cableway([106.57915, 29.56064], [106.5898, 29.55556]), liziba],
  北京: [
    // 景山万春亭，坐在故宫正北的山顶
    monument([116.39049, 39.92352], 0, 15, 1.7, (e) => eaves(e, RED, [[22, 22, 6, 3, 3], [15, 15, 3, 3, 2.5], [9, 9, 2.5, 6, 2.5]])),
    // 北海白塔
    monument([116.38302, 39.92442], 0, 16, 1.7, (e) => {
      e.block(0, 0, 24, 24, 0, 6, WHITE)
      lathe(e, [[6, 9], [9, 7.5], [14, 9.5], [19, 9], [23, 4.5], [24, 3], [34, 1.8], [34.5, 4.2], [35.5, 4.2], [37, 1], [40, 0.3]], WHITE, shell)
    }),
    // 中轴线北端的鼓楼和钟楼
    monument([116.38974, 39.93935], 0, 32, 1.3, (e) => eaves(e, RED, [[54, 34, 20, 4, 4], [48, 28, 8, 9, 4]])),
    monument([116.38964, 39.94102], 0, 22, 1.3, (e) => eaves(e, GREEN, [[32, 32, 20, 3, 3], [22, 22, 10, 9, 4]])),
    // 正阳门和箭楼
    monument([116.39162, 39.89918], 0, 30, 1.2, (e) => eaves(e, RED, [[70, 26, 16, 0.5, 1], [50, 20, 8, 3, 4], [46, 17, 6, 8, 4]])),
    monument([116.39166, 39.89797], 0, 25, 1.2, (e) => eaves(e, GREEN, [[60, 30, 14, 0.5, 1], [54, 24, 16, 8, 4]])),
    // 天坛祈年殿
    monument([116.40662, 39.88225], 0, 45, 1.4, (e) => {
      lathe(e, [[0, 45], [2, 45], [2, 38], [4, 38], [4, 31], [6, 31]], WHITE, shell)
      lathe(e, [[6, 13], [15, 13]], RED)
      lathe(e, [[15, 17.5], [19, 10.5]], BLUE, { kind: KIND.tile })
      lathe(e, [[19, 10.5], [22, 10.5]], RED)
      lathe(e, [[22, 14], [26, 7.5]], BLUE, { kind: KIND.tile })
      lathe(e, [[26, 7.5], [29, 7.5]], RED)
      lathe(e, [[29, 11], [33, 5], [36.5, 1], [39, 0.8]], BLUE, { kind: KIND.tile })
    }),
  ],
  深圳: [
    // 市民中心：大鹏展翅的屋顶，托着一圆一方两座塔
    monument([114.0546, 22.5461], 0, 150, 1, (e) => {
      e.block(0, 0, 130, 84, 0, 34, WHITE)
      for (const u of [-150, 150]) e.block(u, 0, 130, 84, 0, 40, WHITE)
      canopy(e, 486, 150, (p, q) => 44 + 38 * Math.abs(p) ** 1.7 + 9 * Math.cos(p * Math.PI * 2) - 8 * q * q, BLUE, KIND.tile)
      lathe(e, [[0, 15], [88, 15]], RED, { u: -42 })
      e.block(42, 0, 28, 28, 0, 88, OCHRE)
    }),
    monument([114.05036, 22.53664], 0, 48, 1, (e) => lathe(e, [[0, 40], [40, 38], [440, 31], [500, 27], [555, 14], [599, 0.6]], RED, { sides: 8, turn: 0.5 })),
  ],
  香港: [
    bankOfChina,
    // 国际金融中心二期，顶上收成一圈冠齿
    monument([114.1592, 22.2853], 25, 45, 1, (e) => {
      lathe(e, [[0, 38], [250, 38], [252, 36], [330, 36], [332, 33], [380, 32], [398, 28]], RED, { sides: 8, turn: 0.5 })
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        beam(e, e.at(Math.cos(a) * 29, 385, Math.sin(a) * 29), e.at(Math.cos(a) * 24, 414, Math.sin(a) * 24), 5, RED)
      }
    }),
    // 会展中心新翼的飞鸟屋顶
    monument([114.17302, 22.28347], 92, 95, 1, (e) => {
      e.block(0, 0, 220, 130, 0, 26, WHITE)
      // 三层翼，越往上越窄，两端微微翘起
      const wing = (low: number, rise: number, tip: number) => (p: number, q: number) => low + rise * (1 - q * q) + tip * q ** 6 + 5 * p
      e.block(-20, 0, 130, 80, 26, 46, WHITE)
      e.block(-26, 0, 80, 46, 46, 68, WHITE)
      canopy(e, 236, 196, wing(27, 10, 10), BLUE, KIND.shell)
      canopy(e, 170, 138, wing(46, 14, 11), BLUE, KIND.shell, -20)
      canopy(e, 108, 84, wing(66, 18, 10), BLUE, KIND.shell, -26)
    }),
    monument([114.16175, 22.2853], 70, 26, 1.5, (e) => wheel(e, 26, 30, RED)),
    // 尖沙咀钟楼
    monument([114.16954, 22.29359], 0, 12, 1.7, (e) => {
      e.block(0, 0, 10, 10, 0, 30, RED)
      e.block(0, 0, 11.5, 11.5, 30, 31.5, WHITE)
      lathe(e, [[31.5, 4.5], [38, 4.5], [41, 3], [44, 0.4]], WHITE, { sides: 8 })
    }),
  ],
  东京: [
    monument([139.81071, 35.71005], 0, 45, 1, (e) =>
      lathe(e, [[0, 32], [60, 23], [200, 15], [338, 11], [345, 22], [372, 25], [376, 11], [443, 9], [450, 17], [463, 16], [467, 5], [495, 4], [500, 2.4], [634, 0.7]], WHITE),
    ),
  ],
  京都: [
    // 八坂塔和东寺五重塔
    monument([135.77925, 34.99856], 0, 20, 2, (e) => {
      const top = eaves(e, RED, pagoda(46))
      lathe(e, [[top, 0.9], [top + 11, 0.4]], RED, { sides: 6 })
    }),
    monument([135.74872, 34.97987], 0, 22, 1.8, (e) => {
      const top = eaves(e, RED, pagoda(55))
      lathe(e, [[top, 1], [top + 13, 0.4]], RED, { sides: 6 })
    }),
    monument([135.75933, 34.98752], 0, 0, 1.2, (e) => {
      lathe(e, [[25, 8], [36, 4.6], [84, 3.6]], WHITE)
      lathe(e, [[84, 3.6], [88, 9.5], [96, 9.5], [99, 5]], RED)
      lathe(e, [[99, 3], [106, 2], [131, 0.4]], WHITE)
    }),
  ],
  曼哈顿: [
    monument([-74.01319, 40.713], 27, 50, 1, (e) => {
      lathe(e, [[0, 43], [56, 43], [417, 31]], BLUE, { sides: 8, turn: 0.5 })
      lathe(e, [[417, 3], [541, 0.6]], WHITE, { sides: 8 })
    }),
    // 克莱斯勒大厦的尖冠
    monument([-73.97534, 40.7516], 29, 34, 1, (e) => {
      e.block(0, 0, 60, 60, 0, 70, WHITE)
      e.block(0, 0, 44, 44, 70, 125, WHITE)
      e.block(0, 0, 31, 31, 125, 225, WHITE)
      lathe(e, [[225, 17], [240, 15.5], [255, 12], [268, 7.5], [280, 3.5], [319, 0.4]], WHITE, { ...shell, sides: 8, turn: 0.5 })
    }),
  ],
  新加坡: [
    monument([103.86313, 1.28941], 142, 30, 1, (e) => wheel(e, 75, 88, RED)),
    // 滨海湾花园的擎天树
    monument([103.864, 1.28207], 0, 85, 1, (e) =>
      supertrees.forEach(([u, v], i) => {
        const h = 26 + ((i * 7) % 5) * 6
        lathe(e, [[0, 3.6], [h * 0.55, 2.8], [h * 0.8, 5], [h * 0.94, 11], [h, 15]], RED, { u, v, sides: 12 })
      }),
    ),
    // 滨海艺术中心的“榴莲”双壳
    ...([[103.85518, 1.28937, 46, 20], [103.85554, 1.29021, 48, 65]] as const).map(([lng, lat, r, turn]) =>
      monument([lng, lat], turn, 44, 1, (e) => lathe(e, [[0, r], [10, r * 0.98], [20, r * 0.86], [29, r * 0.6], [34, r * 0.3], [36, 1]], OCHRE, { flat: 0.76, kind: KIND.tile })),
    ),
  ],
  吉隆坡: [
    monument([101.70376, 3.15286], 0, 28, 1, (e) =>
      lathe(e, [[0, 16], [18, 9], [272, 6.5], [288, 20], [296, 24], [312, 24], [320, 15], [327, 5.5], [338, 4.5], [350, 2.5], [421, 0.6]], WHITE),
    ),
  ],
  迪拜: [
    monument([55.30037, 25.23547], 21, 50, 1, (e) => {
      for (const u of [-40, 40]) e.block(u, 0, 13, 19, 0, 150, OCHRE)
      e.block(0, 0, 67, 19, 0, 9, OCHRE)
      e.block(0, 0, 67, 19, 134, 150, OCHRE)
    }),
    // 未来博物馆：立在草丘上的椭圆环
    monument([55.28206, 25.21896], -45, 80, 1, (e) => {
      lathe(e, [[0, 62], [8, 50], [15, 30], [17, 1]], GREEN, shell)
      hoop(e, 46, 33, 26, 21, WHITE, KIND.shell)
    }),
  ],
  伦敦: [
    // 大本钟
    monument([-0.12457, 51.5007], 6, 14, 1.5, (e) => {
      e.block(0, 0, 12, 12, 0, 54, OCHRE)
      e.block(0, 0, 14, 14, 54, 67, OCHRE)
      const face = (u: number, v: number) => {
        const dial = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => e.at(u || s * 4.6, 60.5 + t * 4.6, v || s * 4.6))
        e.mesher.quad(dial, KIND.shell, 30, WHITE, e.base, e.at(u, 0, v).sub(e.at(0, 0, 0)))
      }
      for (const s of [-7.3, 7.3]) face(s, 0), face(0, s)
      lathe(e, [[67, 9.6], [76, 5.5], [82, 5.5], [84, 5.5], [92, 1.4], [96, 0.3]], BLUE, { sides: 4, turn: 0.5, kind: KIND.tile })
    }),
    monument([-0.11968, 51.50334], 97, 12, 1, (e) => wheel(e, 60, 69, RED, [1])),
    // 圣保罗大教堂的穹顶和西面双塔
    monument([-0.09844, 51.51376], 164, 0, 1, (e) => {
      lathe(e, [[20, 18], [54, 18], [55, 20], [57, 16.5]], WHITE)
      lathe(e, [[57, 16.5], [66, 15], [74, 11], [80, 5], [82, 3]], BLUE, shell)
      lathe(e, [[82, 3], [96, 3], [101, 1.5], [111, 0.4]], WHITE, { sides: 8 })
      for (const v of [-17, 17]) lathe(e, [[0, 8], [48, 8], [48, 6], [58, 5.5], [67, 0.6]], WHITE, { u: 70, v, sides: 8, turn: 0.5 })
    }),
    // “小黄瓜”和碎片大厦
    monument([-0.08033, 51.51448], 0, 32, 1, (e) => lathe(e, [[0, 24], [35, 27], [70, 28], [105, 26.5], [135, 22], [158, 14], [172, 7], [180, 0.6]], GREEN)),
    monument([-0.08635, 51.5044], 37, 40, 1, (e) => lathe(e, [[0, 40], [235, 13], [310, 1.5]], WHITE, { sides: 4, turn: 0.5 })),
  ],
  巴黎: [
    // 凯旋门
    monument([2.29504, 48.87378], 115, 30, 1.3, (e) => {
      for (const u of [-15, 15]) e.block(u, 0, 15, 22, 0, 30, WHITE)
      e.block(0, 0, 45, 22, 30, 46, WHITE)
      e.block(0, 0, 41, 18, 46, 50, WHITE)
    }),
    // 蒙马特高地上的圣心堂
    monument([2.34302, 48.8868], 86, 48, 1.4, (e) => {
      e.block(-4, 0, 84, 34, 0, 24, WHITE)
      const dome = (u: number, v: number, s: number, h: number) =>
        lathe(e, [[0, 7 * s], [h, 7 * s], [h + 8 * s, 7.4 * s], [h + 17 * s, 5.4 * s], [h + 23 * s, 2 * s], [h + 24 * s, 1.4 * s], [h + 30 * s, 0.4]], WHITE, { ...shell, u, v })
      dome(6, 0, 1.5, 32)
      for (const u of [-10, 22]) for (const v of [-13, 13]) dome(u, v, 0.72, 27)
      e.block(-38, 0, 11, 11, 0, 68, WHITE)
      e.roof(-38, 0, 11, 11, 68, 9, 0.5, WHITE)
    }),
    // 荣军院的金顶
    monument([2.3125, 48.855], 0, 25, 1.2, (e) => {
      e.block(0, 0, 50, 50, 0, 24, WHITE)
      lathe(e, [[24, 17], [48, 17], [50, 15.5]], WHITE)
      lathe(e, [[50, 15.5], [60, 14.5], [69, 10], [76, 4], [84, 3.4], [87, 1.7], [101, 0.4]], RED, { kind: KIND.tile })
    }),
    // 巴黎圣母院
    monument([2.34984, 48.8529], 26, 62, 1.2, (e) => {
      e.block(4, 0, 112, 38, 0, 18, WHITE)
      eaves(e, WHITE, [[104, 13, 17, 11, 0.5]], 18, 6)
      eaves(e, WHITE, [[13, 46, 17, 11, 0.5]], 18, 12)
      for (const v of [-13, 13]) e.block(-54, v, 13, 13, 0, 69, WHITE)
      e.block(-54, 0, 12, 14, 0, 44, WHITE)
      lathe(e, [[42, 2.6], [62, 1.6], [96, 0.3]], BLUE, { u: 12, sides: 8 })
    }),
  ],
  芝加哥: [
    // 汉考克大厦：上窄下宽，外墙是大交叉
    monument([-87.6229, 41.8988], 0, 46, 1, (e) => {
      const half = (h: number) => 40 - (16 * h) / 344
      lathe(e, [[0, half(0) * Math.SQRT2], [344, half(344) * Math.SQRT2]], BLUE, { sides: 4, turn: 0.5, flat: 0.625 })
      for (let k = 0; k < 5; k++) {
        const [h, g] = [k * 66, (k + 1) * 66]
        const [a, b] = [half(h) + 0.6, half(g) + 0.6]
        for (const s of [-1, 1]) for (const t of [-1, 1]) {
          beam(e, e.at(-a * t, h, a * 0.625 * s), e.at(b * t, g, b * 0.625 * s), 2.4, WHITE)
          beam(e, e.at(a * s, h, -a * 0.625 * t), e.at(b * s, g, b * 0.625 * t), 2.4, WHITE)
        }
      }
      for (const u of [-13, 13]) lathe(e, [[344, 1.8], [457, 0.5]], WHITE, { u, sides: 6 })
    }),
    monument([-87.60748, 41.8917], 89, 0, 1.5, (e) => wheel(e, 27, 31, RED)),
  ],
  旧金山: [
    goldenGate(suspension),
    // 泛美金字塔
    monument([-122.40279, 37.79517], 81, 40, 1, (e) => {
      lathe(e, [[0, 37], [212, 7.5], [260, 0.5]], RED, { sides: 4, turn: 0.5 })
      for (const u of [-1, 1]) e.block(u * 13, 0, 6, 7, 110, 190, RED)
    }),
    monument([-122.39693, 37.78978], 50, 42, 1, (e) => lathe(e, [[0, 31], [140, 30.5], [230, 26.5], [290, 19.5], [326, 11]], WHITE)),
    // 双子峰旁的苏特罗塔，三条腿收腰又张开
    monument([-122.4528, 37.7552], 0, 45, 1.2, (e) => {
      const foot = (i: number, h: number, r: number) => e.at(Math.cos((i * Math.PI * 2) / 3) * r, h, Math.sin((i * Math.PI * 2) / 3) * r)
      const waist: [number, number][] = [[0, 24], [160, 11], [235, 16]]
      for (let i = 0; i < 3; i++) {
        waist.slice(1).forEach(([h, r], k) => beam(e, foot(i, ...waist[k]), foot(i, h, r), 6, RED))
        beam(e, foot(i, 235, 16), foot(i, 298, 16), 3, WHITE)
        for (const [h, r] of [[60, 19], [160, 11], [198, 13.5], [235, 16]]) beam(e, foot(i, h, r), foot(i + 1, h, r), 4, RED)
      }
    }),
    // 电报山上的科伊特塔
    monument([-122.40583, 37.80238], 0, 16, 1.5, (e) => lathe(e, [[0, 9], [6, 9], [6, 6.5], [52, 6], [53, 7], [64, 7]], WHITE)),
  ],
  多伦多: [
    monument([-79.38712, 43.64257], 0, 36, 1, (e) =>
      lathe(e, [[0, 28], [30, 15], [120, 9.5], [328, 6.5], [336, 17], [342, 21], [350, 21], [356, 14], [362, 6], [440, 4.5], [446, 8.5], [453, 8], [457, 3], [553, 0.5]], RED),
    ),
    // 罗杰斯中心的圆顶
    monument([-79.38923, 43.64165], 0, 112, 1, (e) => {
      lathe(e, [[0, 106], [32, 106], [34, 102]], WHITE)
      lathe(e, [[34, 102], [52, 90], [68, 66], [79, 38], [85, 12], [86, 1]], WHITE, shell)
    }),
  ],
  悉尼: [
    monument([151.20895, -33.8705], 0, 0, 1, (e) => {
      lathe(e, [[40, 3.6], [232, 3.6], [238, 9], [246, 15], [256, 16], [264, 13]], OCHRE)
      lathe(e, [[264, 9], [272, 7], [276, 2.6], [309, 0.5]], RED)
    }),
  ],
})
