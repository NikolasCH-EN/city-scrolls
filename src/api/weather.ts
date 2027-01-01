import type { City } from '../data/cities'
import { fetchJson } from './http'

export interface Weather {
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
  elevation: number
  current: { temperature_2m: number; wind_speed_10m: number; weather_code: number; cloud_cover: number }
}

// 坐标只精确到一公里左右：天气用不着更细，也免得把住址发出去
// 使用限制：非商用，每天少于 1 万次，须署名
export async function fetchWeather([lng, lat]: City['center'], signal: AbortSignal): Promise<Weather> {
  const { elevation, current } = await fetchJson<Response>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}` +
      '&current=temperature_2m,weather_code,wind_speed_10m,cloud_cover',
    signal,
  )
  // 接口偶尔会缺字段，按读取失败处理
  const numbers = [elevation, current?.temperature_2m, current?.wind_speed_10m, current?.weather_code, current?.cloud_cover]
  if (!numbers.every(Number.isFinite)) throw new Error('天气数据不完整')
  return {
    elevation,
    temperature: current.temperature_2m,
    wind: current.wind_speed_10m,
    code: current.weather_code,
    cloud: current.cloud_cover / 100,
  }
}

const HEAVY = new Set([55, 65, 67, 75, 82, 86, 95, 96, 99])
const LIGHT = new Set([51, 56, 61, 66, 71, 77, 80, 85])

export function atmosphereOf({ code, cloud }: Weather): Atmosphere {
  const strength = HEAVY.has(code) ? 1 : LIGHT.has(code) ? 0.35 : 0.65
  if (code === 45 || code === 48) return { kind: 'fog', strength: 1, cloud }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', strength, cloud }
  if (code >= 51) return { kind: 'rain', strength, cloud }
  return { kind: 'clear', strength: 0, cloud }
}
