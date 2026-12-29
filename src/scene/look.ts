import { Color, MathUtils } from 'three'
import type { Atmosphere } from '../api/weather'
import type { City } from '../data/cities'
import { sunAt } from './sun'
import type { Style, Tint } from './styles'

/** v 从 a 走到 b 时由 0 平滑升到 1；a 可以大于 b */
export const between = (a: number, b: number, v: number) => MathUtils.smoothstep((v - a) / (b - a), 0, 1)

/** 按太阳高度在几组颜料之间过渡，早晚分开 */
export function tintAt({ tints }: Style, altitude: number, morning: boolean): Tint {
  const low = morning ? tints.dawn : tints.dusk
  const blend = (a: Tint, b: Tint, t: number) =>
    Object.fromEntries(
      Object.entries(a).map(([k, v]) => [k, `#${new Color(v).lerp(new Color(b[k as keyof Tint]), t).getHexString()}`]),
    ) as Tint
  return blend(blend(low, tints.noon, between(6, 22, altitude)), tints.night, between(1, -9, altitude))
}

function luminance(color: string) {
  const [r, g, b] = new Color(color).toArray().map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** 界面配色跟着画面走：底色取云雾，字色在墨与金之间选看得清的 */
export function interfaceColors(style: Style, city: City, hour: number) {
  const { azimuth, altitude } = sunAt(city, hour)
  const tint = tintAt(style, altitude, azimuth < 180)
  let paper = tint.mist
  const preferred = [tint.ink, tint.gold]
  const clearest = (inks: string[]) => inks.sort((a, b) => contrast(b, paper) - contrast(a, paper))[0]
  const best = clearest(preferred)
  const ink = clearest([...preferred, '#fff3dc', '#1c1714'])
  const text = contrast(best, paper) >= 5.5 ? best : ink
  // 天色半明半暗时底色不深不浅，往字色的反方向推一点
  const away = new Color(luminance(text) > luminance(paper) ? '#000000' : '#ffffff')
  while (contrast(text, paper) < 5.5) paper = `#${new Color(paper).lerp(away, 0.04).getHexString()}`
  // 强调色和底色太近时（青花的夜晚），改用字色作底、底色作字
  const [accent, onAccent] = contrast(style.accent[0], paper) < 2 ? [text, paper] : style.accent
  return { '--paper': paper, '--ink': text, '--accent': accent, '--on-accent': onAccent }
}

export type Sky = 'live' | Atmosphere['kind']
export const SKIES: Sky[] = ['live', 'clear', 'rain', 'snow', 'fog']
/** 手动选的天气 */
export const staged = (kind: Atmosphere['kind']): Atmosphere => ({ kind, strength: 0.8, cloud: kind === 'clear' ? 0 : 0.9 })
