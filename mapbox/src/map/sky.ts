export const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function mixColor(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return (
    '#' + [0, 1, 2].map((i) => Math.round(mix(channel(a, i), channel(b, i), clamp(t))).toString(16).padStart(2, '0')).join('')
  )
}

/** 0 夜晚，1 白天，中间是晨昏 */
export const dayness = (altitude: number) => clamp((altitude + 6) / 14)
/** 日出日落前后最强，其余为 0 */
export const goldenness = (altitude: number) => clamp(1 - Math.abs(altitude - 2) / 11)
/** 天黑到需要开灯 */
export const isDark = (altitude: number) => altitude < 1

const STOPS: [altitude: number, color: string][] = [
  [-18, '#101a36'], [-8, '#2b3a6b'], [-3, '#8a6a9c'], [1, '#f0a071'], [7, '#f4cf9c'], [16, '#a9cdea'], [45, '#78b1e4'],
]

/** 太阳在某高度时的天空颜色 */
export function skyColor(altitude: number): string {
  const i = STOPS.findIndex(([a]) => a > altitude)
  if (i === 0) return STOPS[0][1]
  if (i < 0) return STOPS[STOPS.length - 1][1]
  const [a0, c0] = STOPS[i - 1]
  const [a1, c1] = STOPS[i]
  return mixColor(c0, c1, (altitude - a0) / (a1 - a0))
}
