import type { City } from '../data/cities'
import { between } from './look'
import { toDate } from './sun'

export type Season = 'live' | 'spring' | 'summer' | 'autumn' | 'winter'
export const SEASONS: Season[] = ['live', 'spring', 'summer', 'autumn', 'winter']

const DAY = 86_400_000
const turn = (degrees: number) => ((degrees % 360) + 360) % 360

/** 太阳黄经（度）：春分是 0，夏至 90，秋分 180，冬至 270。误差约 0.01 度，也就是十几分钟 */
export function sunLongitude(date: Date): number {
  const t = (date.getTime() / DAY - 10957.5) / 36525 // 距 2000 年元旦正午多少个百年
  const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180)
  const m = 357.52911 + 35999.05029 * t
  const centre = (1.914602 - 0.004817 * t) * sin(m) + 0.019993 * sin(2 * m) + 0.000289 * sin(3 * m)
  return turn(280.46646 + 36000.76983 * t + centre - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * t))
}

/** 季节走到哪里，用黄经表示。南半球的季节正好相反 */
const phase = ({ center: [, lat] }: City, date: Date) => turn(sunLongitude(date) + (lat < 0 ? 180 : 0))

/** 当地今天在哪个节气里：index 从春分数起，days 是交节后第几天，0 就是当天 */
export function termOf(city: City): { index: number; days: number } {
  const midnight = toDate(city.tz, 24).getTime() // 今天之内交节就算今天
  const at = (days: number) => Math.floor(phase(city, new Date(midnight - days * DAY)) / 15)
  const index = at(0)
  let days = 0
  while (days < 16 && at(days + 1) === index) days++
  return { index, days }
}

/** 草木的样子，各项 0~1 */
export interface Foliage {
  bloom: number // 春花
  fresh: number // 新绿
  autumn: number // 秋叶
  bare: number // 落尽叶子
  plum: number // 梅花
}
const STAGED = { spring: 10, summer: 100, autumn: 222, winter: 300 }

export function foliageOf(city: City, season: Season): Foliage {
  const where = season === 'live' ? phase(city, new Date()) : STAGED[season]
  // 热带和亚热带常绿，越往两极四季越分明
  const strength = season === 'live' ? between(20, 33, Math.abs(city.center[1])) : 1
  /** 黄经从 a 到 b 渐渐开始，c 到 d 渐渐结束 */
  const during = (a: number, b: number, c: number, d: number) => {
    const from = (x: number) => turn(x - a)
    return strength * Math.min(between(0, from(b), from(where)), between(from(d), from(c), from(where)))
  }
  return {
    bloom: during(335, 350, 22, 45),
    fresh: during(345, 0, 45, 75),
    autumn: during(185, 208, 235, 258),
    bare: during(232, 262, 325, 350),
    plum: during(265, 285, 335, 352),
  }
}
