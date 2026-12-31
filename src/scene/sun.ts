import SunCalc from 'suncalc'
import type { City } from '../data/cities'

const HOUR = 3_600_000
const DEG = 180 / Math.PI

const formats = new Map<string, Intl.DateTimeFormat>() // 创建很慢，按时区缓存

function formatOf(tz: string) {
  let format = formats.get(tz)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
    formats.set(tz, format)
  }
  return format
}

/** 某一时刻该时区的 UTC 偏移（毫秒），已含夏令时 */
function offsetAt(tz: string, utc: number): number {
  const parts = formatOf(tz).formatToParts(utc)
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return local - Math.floor(utc / 60_000) * 60_000
}

/** 城市当地的今天，以 UTC 零点表示 */
function localDay(tz: string): number {
  const now = Date.now()
  return Math.floor((now + offsetAt(tz, now)) / (24 * HOUR)) * 24 * HOUR
}

/** 当地现在几点（小时，精确到分） */
export function localHour(tz: string): number {
  const now = Date.now()
  return Math.floor((now + offsetAt(tz, now) - localDay(tz)) / 60_000) / 60
}

/** 当地今天 hour 点对应的真实时刻 */
export function toDate(tz: string, hour: number): Date {
  const local = localDay(tz) + hour * HOUR
  const guess = local - offsetAt(tz, local)
  return new Date(local - offsetAt(tz, guess))
}

/** 当地时间 hour 点的太阳位置（度）。方位角以正北为 0，顺时针 */
export function sunAt({ center: [lng, lat], tz }: City, hour: number) {
  const p = SunCalc.getPosition(toDate(tz, hour), lat, lng)
  // SunCalc 的方位角是弧度，以正南为 0
  return { azimuth: (p.azimuth * DEG + 180) % 360, altitude: p.altitude * DEG }
}

/** 今天日出、日落的当地时间（小时）；极昼极夜时为 null */
export function daylight({ center: [lng, lat], tz }: City) {
  const { sunrise, sunset } = SunCalc.getTimes(toDate(tz, 12), lat, lng)
  if (Number.isNaN(sunrise.getTime()) || Number.isNaN(sunset.getTime())) return null
  const toHour = (d: Date) => (d.getTime() + offsetAt(tz, d.getTime()) - localDay(tz)) / HOUR
  return { sunrise: toHour(sunrise), sunset: toHour(sunset) }
}

const HOURS = '子丑寅卯辰巳午未申酉戌亥'
export const period = (hour: number) => `${HOURS[Math.floor(((hour + 1) % 24) / 2)]}时`
/** 如“酉时 17:48” */
export const chineseHour = (hour: number) => `${period(hour)} ${formatHour(hour)}`

/** 当地日期的年、月、日 */
export function gregorianOf(tz: string, hour: number): [year: number, month: number, day: number] {
  const parts = formatOf(tz).formatToParts(toDate(tz, hour))
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return [get('year'), get('month'), get('day')]
}

/** 浏览器自带的农历在朔日贴近半夜时会差一天，2026–2035 年间只有这两个正月，按香港天文台的历表改正 */
const MENDED = [
  { from: Date.UTC(2027, 1, 6), days: 30, year: '丁未' },
  { from: Date.UTC(2030, 1, 3), days: 29, year: '庚戌' },
]
/** 当地日期的农历：干支年、月、日 */
export function lunarOf(tz: string, hour: number): { year: string; month: string; day: number } {
  const [y, m, d] = gregorianOf(tz, hour)
  const today = Date.UTC(y, m - 1, d)
  if (today === Date.UTC(2030, 1, 2)) return { year: '己酉', month: '腊月', day: 30 }
  for (const { from, days, year } of MENDED) {
    const day = (today - from) / (24 * HOUR) + 1
    if (day >= 1 && day <= days) return { year, month: '正月', day }
  }
  const parts = new Intl.DateTimeFormat('zh-u-ca-chinese-nu-latn', { timeZone: tz, year: 'numeric', month: 'long', day: 'numeric' }).formatToParts(toDate(tz, hour))
  const get = (type: string) => parts.find((p) => (p.type as string) === type)?.value ?? ''
  return { year: get('yearName'), month: get('month'), day: parseInt(get('day')) }
}

const DAYS = [...'一二三四五六七八九十']
/** 农历写法，如“丙午年冬月二十” */
export function lunarDate(tz: string, hour: number): string {
  const { year, month, day } = lunarOf(tz, hour)
  const name = day === 20 ? '二十' : day === 30 ? '三十' : `${['初', '十', '廿'][Math.floor((day - 1) / 10)]}${DAYS[(day - 1) % 10]}`
  return `${year}年${month}${name}`
}

export function formatHour(hour: number): string {
  const minutes = Math.round(hour * 60) % 1440 // 高纬度夏季的日落可能在次日凌晨
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
