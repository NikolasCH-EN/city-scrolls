import type { City } from '../data/cities'
import { fetchJson } from './http'

export interface Weather {
  timezone: string
  elevation: number
  temperature: number
  wind: number // km/h
  code: number // WMO 天气代码
  cloud: number // 0~1
}

/** 影响画面的天气 */
export interface Atmosphere {
  kind: 'clear' | 'fog' | 'rain' | 'snow'
  strength: number // 0~1
  cloud: number // 0~1
}

interface Response {
  timezone: string
  elevation: number
  current: { temperature_2m: number; wind_speed_10m: number; weather_code: number; cloud_cover: number }
}

// 使用限制：非商用，每天少于 1 万次，须署名
export async function fetchWeather([lng, lat]: City['center'], signal: AbortSignal): Promise<Weather> {
  const { timezone, elevation, current } = await fetchJson<Response>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      '&current=temperature_2m,weather_code,wind_speed_10m,cloud_cover&timezone=auto',
    signal,
  )
  // 接口偶尔会缺字段，按读取失败处理
  const numbers = [elevation, current?.temperature_2m, current?.wind_speed_10m, current?.weather_code, current?.cloud_cover]
  if (!timezone || !numbers.every(Number.isFinite)) throw new Error('天气数据不完整')
  return {
    timezone,
    elevation,
    temperature: current.temperature_2m,
    wind: current.wind_speed_10m,
    code: current.weather_code,
    cloud: current.cloud_cover / 100,
  }
}

const NAMES: Record<number, string> = {
  0: '晴', 1: '大致晴朗', 2: '局部多云', 3: '阴', 45: '雾', 48: '雾凇',
  51: '小毛毛雨', 53: '毛毛雨', 55: '大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '米雪',
  80: '小阵雨', 81: '阵雨', 82: '强阵雨', 85: '小阵雪', 86: '大阵雪',
  95: '雷暴', 96: '雷暴伴冰雹', 99: '强雷暴伴冰雹',
}
export const weatherName = (code: number) => NAMES[code] ?? '未知天气'

const HEAVY = new Set([55, 65, 67, 75, 82, 86, 95, 96, 99])
const LIGHT = new Set([51, 56, 61, 66, 71, 77, 80, 85])

export function atmosphereOf({ code, cloud }: Weather): Atmosphere {
  const strength = HEAVY.has(code) ? 1 : LIGHT.has(code) ? 0.35 : 0.65
  if (code === 45 || code === 48) return { kind: 'fog', strength: 1, cloud }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', strength, cloud }
  if (code >= 51) return { kind: 'rain', strength, cloud }
  return { kind: 'clear', strength: 0, cloud }
}
