import type { ExpressionSpecification } from 'mapbox-gl'
import type { City } from '../data/cities'

const DEFAULT_HEIGHT = 3 // Mapbox 缺高度数据时填的默认值
const FLOOR = 3 // 米
// 本来就矮的建筑，3 m 是合理高度，不补
const LOW_TYPES = [
  'garage', 'garages', 'carport', 'shed', 'garbage_shed', 'hut', 'cabin', 'kiosk', 'roof', 'service', 'greenhouse',
  'conservatory', 'farm_auxiliary', 'barn', 'stable', 'bungalow', 'houseboat', 'static_caravan', 'bunker', 'pavilion',
  'ruins', 'temple', 'shrine',
]
const HOUSE_TYPES = ['house', 'detached', 'semidetached_house', 'terrace']
const HOUSE_FLOORS = [2, 3]

/** 真实高度缺失、需要用估算值代替 */
export function isEstimated(p: Record<string, unknown> | null): boolean {
  return Number(p?.height) === DEFAULT_HEIGHT && !Number(p?.min_height) && !LOW_TYPES.includes(String(p?.type))
}

/**
 * 由 id 算出 0~1 的固定伪随机数，同一栋楼每次结果相同。
 * 6185 / 10007 接近黄金分割比，编号相邻的楼也会错开；不同用途换乘数，避免高度和颜色总是同步变化。
 */
export const randomById = (multiplier = 6185): ExpressionSpecification => [
  '/',
  ['%', ['*', ['to-number', ['id'], 0], multiplier], 10007],
  10007,
]

/** 有真实高度就用真实高度，否则在该城市的常见层数区间内估一个。判断条件须与 isEstimated 一致 */
export function heightExpression({ infillFloors: [min, max] }: City): ExpressionSpecification {
  const height: ExpressionSpecification = ['to-number', ['get', 'height'], 0]
  const typeIn = (types: string[]): ExpressionSpecification => ['in', ['to-string', ['get', 'type']], ['literal', types]]
  const floors = (lo: number, hi: number): ExpressionSpecification => [
    '*',
    FLOOR,
    ['+', lo, ['floor', ['*', randomById(), hi - lo + 1]]],
  ]
  return [
    'case',
    [
      'any',
      ['!=', height, DEFAULT_HEIGHT],
      ['!=', ['to-number', ['get', 'min_height'], 0], 0],
      typeIn(LOW_TYPES),
    ],
    height,
    typeIn(HOUSE_TYPES),
    floors(HOUSE_FLOORS[0], HOUSE_FLOORS[1]),
    floors(min, max),
  ]
}
