import { Vector3 } from 'three'
import type { City } from '../data/cities'
import { NEAR, type CityData, type Ground, type Point } from './data'
import { KIND, LANDMARK, rectangle, type Box, type Mesher } from './mesher'
import { monumentsWith, type Suspension } from './monuments'

type LngLat = [lng: number, lat: number]

export interface Site {
  mesher: Mesher
  ground: Ground
  deck: Ground // 桥面高度
  cables: number[] // 细线，两点六个数
}
export interface Landmark {
  covers: (x: number, z: number) => boolean // 这里原有的建筑不画
  carries?: (x: number, z: number) => boolean // 这里的桥不用自动加桥塔
  build: (site: Site) => void
}

const within = ([x, z]: Point, radius: number) => (px: number, pz: number) => Math.hypot(px - x, pz - z) < radius

/** 洪崖洞：依山而建的吊脚楼，沿嘉陵江岸层层后退 */
function hongyadong(project: CityData['project']): Landmark {
  const [x, z] = project(106.57534, 29.56507)
  return {
    covers: within([x, z], 70),
    build({ mesher, ground }) {
      const [a, b] = [project(106.5738, 29.56462), project(106.5768, 29.56545)]
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
      const [nx, nz] = [-Math.sin(angle), Math.cos(angle)] // 背江的方向
      const base = Math.max(6, ground(x - nx * 25, z - nz * 25))
      for (let tier = 0; tier < 7; tier++) {
        const back = tier * 5
        const wide = 150 - tier * 9
        const y = base + tier * 10
        const wings = tier < 3 ? [-0.36, 0, 0.36] : tier < 5 ? [-0.24, 0.24] : [0]
        for (const offset of wings) {
          const box: Box = {
            x: x + nx * (back - 12) + Math.cos(angle) * offset * wide,
            z: z + nz * (back - 12) + Math.sin(angle) * offset * wide,
            angle, long: (wide / wings.length) * 0.92, short: 26 - tier * 1.5,
          }
          const seed = LANDMARK + tier * 0.004
          mesher.prism([rectangle(box)], tier ? y : base - 14, y + 7.5, base, seed, false)
          mesher.hipRoof(box, y + 7.5, 7, 3.4, seed, base)
        }
      }
    },
  }
}

interface Profile {
  at: LngLat
  angle: number
  outline: [height: number, half: number][] // 由下到上，每个高度处的半宽
  legs: [height: number, thickness: number][] // 分腿的部分，每条腿的粗细
  decks: [height: number, half: number, thickness: number][]
}

/** 四条腿往上收拢的铁塔 */
const ironTower =
  ({ at, angle, outline, legs, decks }: Profile) =>
  (project: CityData['project']): Landmark => {
    const [x, z] = project(...at)
    return {
      covers: within([x, z], outline[0][1] * 1.7),
      build({ mesher, ground }) {
        const base = ground(x, z)
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        const point = (u: number, h: number, v: number) => new Vector3(x + u * cos - v * sin, base + h, z + u * sin + v * cos)
        /** 上下两个正方形之间的四个斜面 */
        const taper = (u0: number, v0: number, r0: number, h0: number, u1: number, v1: number, r1: number, h1: number) => {
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
          corners.forEach(([a, b], i) => {
            const [c, d] = corners[(i + 1) % 4]
            const out = point((a + c) / 2, 0, (b + d) / 2).sub(point(0, 0, 0))
            mesher.quad(
              [point(u0 + a * r0, h0, v0 + b * r0), point(u0 + c * r0, h0, v0 + d * r0), point(u1 + c * r1, h1, v1 + d * r1), point(u1 + a * r1, h1, v1 + b * r1)],
              KIND.wall, 330, LANDMARK, base, out,
            )
          })
        }
        outline.slice(1).forEach(([h1, w1], i) => {
          const [h0, w0] = outline[i]
          if (i + 1 >= legs.length) return taper(0, 0, w0, h0, 0, 0, w1, h1)
          const [t0, t1] = [legs[i][1] / 2, legs[i + 1][1] / 2]
          for (const a of [-1, 1]) for (const b of [-1, 1]) taper(a * (w0 - t0), b * (w0 - t0), t0, h0, a * (w1 - t1), b * (w1 - t1), t1, h1)
        })
        for (const [h, half, thickness] of decks)
          mesher.prism([rectangle({ x, z, angle, long: half * 2, short: half * 2 })], base + h, base + h + thickness, base, LANDMARK)
      },
    }
  }

/** 悬索桥：给定桥塔位置和两端锚点，主缆在塔间自然下垂 */
const suspension: Suspension =
  (start, towers, end) =>
  (project) => {
    const feet = towers.map(([lng, lat]) => project(lng, lat))
    const [a, b] = [project(...start), project(...end)]
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    const side = [-Math.sin(angle) * 13, Math.cos(angle) * 13]
    const line = [a, ...feet, b]
    return {
      covers: (x, z) => feet.some((p) => within(p, 45)(x, z)),
      carries: (x, z) => line.slice(1).some(([bx, bz], i) => {
        const [ax, az] = line[i]
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
        return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < 90
      }),
      build({ mesher, deck, cables }) {
        const tops = [deck(...a) + 2, ...towers.map((t) => t[2]), deck(...b) + 2]
        feet.forEach(([x, z], i) => {
          for (const s of [-1, 1]) {
            const leg: Box = { x: x + side[0] * s, z: z + side[1] * s, angle, long: 11, short: 7 }
            mesher.prism([rectangle(leg)], 0, towers[i][2], 0, LANDMARK)
          }
          // 两根塔柱之间的横梁
          for (const h of [0.62, 0.93]) mesher.prism([rectangle({ x, z, angle, long: 7, short: 26 })], towers[i][2] * h, towers[i][2] * h + 6, 0, LANDMARK)
        })
        for (const s of [-1, 1])
          line.slice(1).forEach(([bx, bz], i) => {
            const [ax, az] = line[i]
            const steps = Math.max(4, Math.round(Math.hypot(bx - ax, bz - az) / 24))
            const at = (k: number) => {
              const t = k / steps
              const [x, z] = [ax + (bx - ax) * t + side[0] * s, az + (bz - az) * t + side[1] * s]
              const road = deck(x, z)
              // 两塔之间垂到接近桥面，边跨近似直线
              const straight = tops[i] + (tops[i + 1] - tops[i]) * t
              const main = i > 0 && i < line.length - 2
              const sag = main ? (Math.min(tops[i], tops[i + 1]) - road - 8) * 4 * t * (1 - t) : 12 * 4 * t * (1 - t)
              return { x, z, road, y: Math.max(road + 3, straight - Math.max(0, sag)) }
            }
            for (let k = 0; k < steps; k++) {
              const [p, q] = [at(k), at(k + 1)]
              cables.push(p.x, p.y, p.z, q.x, q.y, q.z)
              if (k) cables.push(p.x, p.y, p.z, p.x, p.road, p.z)
            }
          })
      },
    }
  }

/** 悉尼海港大桥：两片桁架拱，桥面从中间穿过 */
function harbourBridge(project: CityData['project']): Landmark {
  const [a, b] = [project(151.20932, -33.85422), project(151.2118, -33.85022)]
  const span = Math.hypot(b[0] - a[0], b[1] - a[1])
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const [ux, uz] = [Math.cos(angle), Math.sin(angle)]
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return {
    covers: (x, z) => within(a, 60)(x, z) || within(b, 60)(x, z),
    carries: within(middle, span * 0.9),
    build({ mesher, deck, cables }) {
      const STEPS = 24
      const rise = (t: number) => 4 * t * (1 - t)
      for (const s of [-1, 1]) {
        const at = (t: number, y: number, w: number) => new Vector3(a[0] + ux * span * t - uz * (s * 16 + w), y, a[1] + uz * span * t + ux * (s * 16 + w))
        const lower = (t: number) => 10 + rise(t) * 106
        const upper = (t: number) => 62 + rise(t) * 72
        for (let i = 0; i < STEPS; i++) {
          const [t, q] = [i / STEPS, (i + 1) / STEPS]
          const out = at(0, 0, s).sub(at(0, 0, 0))
          // 上下两道弦杆
          for (const [curve, thick] of [[lower, 6], [upper, 5]] as const) {
            for (const w of [-2, 2]) mesher.quad([at(t, curve(t), w), at(q, curve(q), w), at(q, curve(q) + thick, w), at(t, curve(t) + thick, w)], KIND.wall, 134, LANDMARK, 0, w * s > 0 ? out : out.clone().negate())
            mesher.quad([at(t, curve(t) + thick, -2), at(q, curve(q) + thick, -2), at(q, curve(q) + thick, 2), at(t, curve(t) + thick, 2)], KIND.wall, 134, LANDMARK, 0, new Vector3(0, 1, 0))
          }
          // 腹杆和吊杆
          const web = (p: Vector3, r: Vector3) => cables.push(p.x, p.y, p.z, r.x, r.y, r.z)
          web(at(t, lower(t), 0), at(t, upper(t), 0))
          web(at(t, i % 2 ? lower(t) : upper(t), 0), at(q, i % 2 ? upper(q) : lower(q), 0))
          const p = at(t, 0, 0)
          const road = deck(p.x, p.z)
          if (lower(t) > road + 4) web(at(t, lower(t), 0), at(t, road, 0))
        }
        // 两端的石塔
        for (const t of [-0.02, 1.02]) {
          const p = at(t, 0, 6 * s)
          mesher.prism([rectangle({ x: p.x, z: p.z, angle, long: 20, short: 13 })], 0, 89, 0, 0.12)
        }
      }
    },
  }
}

/** 悉尼歌剧院：基座上两排帆形壳顶，朝北迎着海 */
function operaHouse(project: CityData['project']): Landmark {
  const [x, z] = project(151.2153, -33.8568)
  return {
    covers: within([x, z], 105),
    build({ mesher, ground }) {
      const base = Math.max(3, ground(x, z))
      const heading = (-82 * Math.PI) / 180 // 壳口朝北略偏东
      mesher.prism([rectangle({ x, z, angle: heading, long: 185, short: 104 })], 0, base + 11, base, 0.12)
      const hall = (offset: number, turn: number, size: number) => {
        const angle = heading + turn
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        const at = (u: number, h: number, v: number) => new Vector3(x + u * cos - (v + offset) * sin, base + 11 + h, z + u * sin + (v + offset) * cos)
        const shell = (from: number, length: number, height: number, half: number) => {
          for (const s of [-1, 1]) {
            // 从脊线到落脚点之间的曲面，中间略鼓
            const surface = (p: number, q: number) => {
              const ridge = [from + length * p, height * Math.sin((p * Math.PI) / 2), 0]
              const foot = [from + length * 0.42, 0, half * s]
              const bulge = Math.sin(q * Math.PI) * half * 0.28
              return at(ridge[0] + (foot[0] - ridge[0]) * q, ridge[1] * (1 - q) + bulge, foot[2] * q + bulge * s)
            }
            for (let i = 0; i < 5; i++)
              for (let j = 0; j < 3; j++) {
                const [p0, p1, q0, q1] = [i / 5, (i + 1) / 5, j / 3, (j + 1) / 3]
                mesher.quad([surface(p0, q0), surface(p1, q0), surface(p1, q1), surface(p0, q1)], KIND.shell, 30, 0.3, base, at(0, 1, s).sub(at(0, 0, 0)))
              }
          }
        }
        shell(8 * size, 62 * size, 54 * size, 24 * size)
        shell(-28 * size, 56 * size, 45 * size, 25 * size)
        shell(-58 * size, 46 * size, 32 * size, 21 * size)
        shell(-48 * size, -34 * size, 26 * size, 18 * size) // 最南端的一片背向而立
      }
      hall(-24, 0.05, 1)
      hall(27, -0.05, 0.84)
    },
  }
}

const LANDMARKS: Record<string, ((project: CityData['project']) => Landmark)[]> = {
  重庆: [hongyadong],
  巴黎: [
    ironTower({
      at: [2.29448, 48.85837],
      angle: Math.PI / 4,
      outline: [[0, 62], [57, 34], [115, 19], [190, 9], [276, 5], [300, 3], [330, 0.8]],
      legs: [[0, 25], [57, 15], [115, 11]],
      decks: [[55, 37, 5], [113, 21, 5], [274, 8, 6]],
    }),
  ],
  东京: [
    ironTower({
      at: [139.74544, 35.65858],
      angle: 0.35,
      outline: [[0, 46], [50, 30], [145, 13], [250, 5], [262, 2.5], [333, 0.8]],
      legs: [[0, 13], [50, 11], [145, 9]],
      decks: [[143, 17, 14], [247, 8, 8]],
    }),
  ],
  旧金山: [
    suspension(
      [-122.3885, 37.7883],
      [[-122.38586, 37.79076, 160], [-122.38068, 37.7956, 160], [-122.37788, 37.79812, 67], [-122.37511, 37.8008, 160], [-122.36993, 37.80564, 160]],
      [-122.3672, 37.8081],
    ),
  ],
  曼哈顿: [
    suspension([-74.001, 40.7094], [[-73.99834, 40.70727, 84], [-73.99436, 40.7041, 84]], [-73.9917, 40.702]),
    suspension([-73.993, 40.7113], [[-73.9915, 40.70881, 102], [-73.98945, 40.70511, 102]], [-73.9881, 40.7027]),
    suspension([-73.9781, 40.7153], [[-73.97479, 40.71442, 94], [-73.96935, 40.71293, 94]], [-73.966, 40.7119]),
  ],
  悉尼: [harbourBridge, operaHouse],
}

const MONUMENTS = monumentsWith(suspension)

/** 画某个地址一带时，有些地标在画外，要略去 */
export const landmarksOf = (city: City, project: CityData['project']) =>
  [...(LANDMARKS[city.name] ?? []), ...(MONUMENTS[city.name] ?? [])].flatMap((make) => {
    let outside = false
    const landmark = make((lng, lat) => {
      const point = project(lng, lat)
      outside ||= Math.max(...point.map(Math.abs)) > NEAR - 200
      return point
    })
    return outside ? [] : [landmark]
  })
