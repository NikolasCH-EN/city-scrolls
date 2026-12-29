import type { City } from '../data/cities'
import { daylight, sunAt } from './sun'

/** 取景：站在 from 方位，朝中心看；tilt 为俯角，distance 单位米 */
export interface View {
  from: number
  tilt: number
  distance: number
}
export interface Moment extends View {
  id: 'dawn' | 'noon' | 'dusk' | 'night'
  hour: number
}

const opposite = (azimuth: number) => (azimuth + 180) % 360

/** 四个时刻各配一个取景：早晚迎着太阳，正午和夜晚看城市最好的一面 */
export function momentsOf(city: City): Moment[] {
  const { zoom = 1 } = city
  const { sunrise, sunset } = daylight(city) ?? { sunrise: 6.5, sunset: 18 } // 极昼极夜时按平常的钟点
  const dawn = (sunrise + 0.22 + 24) % 24
  const dusk = Math.min(23.5, sunset - 0.25)
  return [
    { id: 'dawn', hour: dawn, from: opposite(sunAt(city, dawn).azimuth), tilt: 9.5, distance: 5200 * zoom },
    { id: 'noon', hour: 12.8, from: opposite(city.look), tilt: 17, distance: 4700 * zoom },
    { id: 'dusk', hour: dusk, from: opposite(sunAt(city, dusk).azimuth), tilt: 9.5, distance: 5200 * zoom },
    { id: 'night', hour: Math.min(23.75, sunset + 2), from: opposite(city.look), tilt: 13, distance: 4300 * zoom },
  ]
}

/** 任意钟点的取景：太阳低时迎着它，其余时候看最好的一面 */
export function viewAt(city: City, hour: number): View {
  const { zoom = 1 } = city
  const { azimuth, altitude } = sunAt(city, hour)
  return altitude > -2 && altitude < 10
    ? { from: opposite(azimuth), tilt: 9.5, distance: 5200 * zoom }
    : { from: opposite(city.look), tilt: 15, distance: 4600 * zoom }
}
