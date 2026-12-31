import { toDate } from './sun'

export type Show = 'fireworks' | 'lanterns'
export const SHOWS: Show[] = ['fireworks', 'lanterns']

/** 当地今天是不是节日：除夕到初三、元旦前后放烟花，元宵放天灯 */
export function festivalOf(tz: string): Show | null {
  const format = (locale: string) => new Intl.DateTimeFormat(locale, { timeZone: tz, month: 'long', day: 'numeric' })
  const read = (locale: string, hour: number) => {
    const parts = format(locale).formatToParts(toDate(tz, hour))
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    return `${get('month')} ${parseInt(get('day'))}`
  }
  const lunar = read('zh-u-ca-chinese-nu-latn', 12)
  if (lunar === '正月 15') return 'lanterns'
  if (['正月 1', '正月 2', '正月 3'].includes(lunar) || read('zh-u-ca-chinese-nu-latn', 36) === '正月 1') return 'fireworks'
  return ['December 31', 'January 1'].includes(read('en-US', 12)) ? 'fireworks' : null
}
