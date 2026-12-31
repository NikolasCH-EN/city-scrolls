import { Matrix3, Vector3 } from 'three'
import type { City } from '../data/cities'
import { toDate } from './sun'

// 天上的位置都用赤道坐标（赤经、赤纬）存，再按当地的经纬度和时刻转到地平：x 向东，y 向上，z 向南

const RAD = Math.PI / 180
const wrap = (degrees: number) => ((degrees % 360) + 360) % 360

/** 赤经赤纬（度）对应的单位向量 */
export const toVector = (ra: number, dec: number) => new Vector3(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD))

/** 从赤道坐标转到当地地平坐标 */
export function sphereAt({ center: [lng, lat], tz }: City, hour: number): Matrix3 {
  const days = toDate(tz, hour).getTime() / 86_400_000 - 10957.5 // 距 2000 年元旦正午
  const sidereal = wrap(280.46061837 + 360.98564736629 * days + lng) * RAD
  const [s, c, sl, cl] = [Math.sin(sidereal), Math.cos(sidereal), Math.sin(lat * RAD), Math.cos(lat * RAD)]
  // 三行依次是东、上、南
  return new Matrix3().set(-s, c, 0, cl * c, cl * s, sl, sl * c, sl * s, -cl)
}

export interface Star {
  at: Vector3
  magnitude: number
  tint: number // 色指数，越大越红
  zh: string
  en: string
  proper: string // 国际通用名
}
export interface Asterism {
  zh: string
  en: string
  mansion: number // 二十八宿的次序，从角宿 0 数起；其余星官为 -1
  lines: number[][] // 每条线依次经过哪些星
}
export interface SkyMap {
  stars: Star[]
  groups: Asterism[]
}

let map: Promise<SkyMap> | null = null
/** 星表和中国星官，第一次用到时才下载。来源和许可写在文件里 */
export function loadSky(): Promise<SkyMap> {
  map ??= fetch(`${import.meta.env.BASE_URL}sky.json`, { signal: AbortSignal.timeout(30_000) })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.json() as Promise<{ stars: number[]; names: string[]; groups: Asterism[] }>
    })
    .then(({ stars, names, groups }) => ({
      groups,
      stars: names.map((name, i) => {
        const [ra, dec, magnitude, tint] = stars.slice(i * 4, i * 4 + 4)
        const [zh = '', en = '', proper = ''] = name.split('|')
        return { at: toVector(ra / 1000, dec / 1000), magnitude: magnitude / 100, tint: tint / 100, zh, en, proper }
      }),
    }))
  map.catch(() => (map = null)) // 失败了下次再试
  return map
}

/** 轨道根数及每百年的变化：半长轴、偏心率、倾角、平黄经、近日点黄经、升交点黄经。取自 JPL，1800–2050 年适用 */
type Orbit = [value: number, rate: number][]
const EARTH: Orbit = [[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]]
const PLANETS: { zh: string; en: string; tint: number; orbit: Orbit; shine: (phase: number) => number }[] = [
  { zh: '辰星 · 水星', en: 'Mercury', tint: 0.9, shine: (i) => -0.42 + 0.038 * i - 0.000273 * i ** 2 + 0.000002 * i ** 3,
    orbit: [[0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]] },
  { zh: '太白 · 金星', en: 'Venus', tint: 0.5, shine: (i) => -4.4 + 0.0009 * i + 0.000239 * i ** 2 - 0.00000065 * i ** 3,
    orbit: [[0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]] },
  { zh: '荧惑 · 火星', en: 'Mars', tint: 1.7, shine: (i) => -1.52 + 0.016 * i,
    orbit: [[1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]] },
  { zh: '岁星 · 木星', en: 'Jupiter', tint: 0.8, shine: () => -9.4,
    orbit: [[5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]] },
  { zh: '镇星 · 土星', en: 'Saturn', tint: 1.1, shine: () => -8.7,
    orbit: [[9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]] },
]

/** 绕太阳走到了哪里，黄道坐标，单位是日地距离 */
function orbitAt(orbit: Orbit, t: number): Vector3 {
  const [a, e, tilt, mean, perihelion, node] = orbit.map(([value, rate]) => value + rate * t)
  const m = wrap(mean - perihelion) * RAD
  let k = m
  for (let i = 0; i < 8; i++) k -= (k - e * Math.sin(k) - m) / (1 - e * Math.cos(k))
  const [x, y] = [a * (Math.cos(k) - e), a * Math.sqrt(1 - e * e) * Math.sin(k)]
  return new Vector3(x, y, 0)
    .applyAxisAngle(new Vector3(0, 0, 1), (perihelion - node) * RAD)
    .applyAxisAngle(new Vector3(1, 0, 0), tilt * RAD)
    .applyAxisAngle(new Vector3(0, 0, 1), node * RAD)
}

/** 肉眼可见的五颗行星，当日分点的赤道坐标，误差几角分 */
export function planetsAt(date: Date): Star[] {
  const t = (date.getTime() / 86_400_000 - 10957.5) / 36525
  const earth = orbitAt(EARTH, t)
  return PLANETS.map(({ zh, en, tint, orbit, shine }) => {
    const sun = orbitAt(orbit, t)
    const seen = sun.clone().sub(earth)
    const phase = sun.angleTo(seen) / RAD
    const magnitude = shine(phase) + 5 * Math.log10(sun.length() * seen.length())
    // 岁差：黄经从 2000 年推到今天；再从黄道转到赤道
    const at = seen.normalize().applyAxisAngle(new Vector3(0, 0, 1), 1.396971 * t * RAD).applyAxisAngle(new Vector3(1, 0, 0), (23.439291 - 0.0130042 * t) * RAD)
    return { at, magnitude, tint, zh, en, proper: '' }
  })
}
