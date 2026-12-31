import { gregorianOf, lunarOf } from './sun'

export type Show = 'fireworks' | 'lanterns'
export const SHOWS: Show[] = ['fireworks', 'lanterns']

/** 当地今天是不是节日：除夕到初三、元旦前后放烟花，元宵放天灯 */
export function festivalOf(tz: string): Show | null {
  const { month, day } = lunarOf(tz, 12)
  if (month === '正月' && day === 15) return 'lanterns'
  const tomorrow = lunarOf(tz, 36)
  if ((month === '正月' && day <= 3) || (tomorrow.month === '正月' && tomorrow.day === 1)) return 'fireworks'
  const [, m, d] = gregorianOf(tz, 12)
  return (m === 12 && d === 31) || (m === 1 && d === 1) ? 'fireworks' : null
}
