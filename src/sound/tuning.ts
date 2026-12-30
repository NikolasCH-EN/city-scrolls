import type { City } from '../data/cities'

/** 古琴传统的五种调弦，由正调松紧几根弦得来。数字是七根空弦的 MIDI 音高，由低到高 */
export const TUNINGS = {
  zheng: [36, 38, 41, 43, 45, 48, 50], // 正调
  ruibin: [36, 38, 41, 43, 46, 48, 50], // 蕤宾：紧五弦，《潇湘水云》用它
  manjiao: [36, 38, 40, 43, 45, 48, 50], // 慢角：慢三弦
  qingshang: [36, 39, 41, 43, 46, 48, 51], // 清商：紧二、五、七弦，最苍凉
  mangong: [35, 38, 40, 43, 45, 47, 50], // 慢宫：慢一、三、六弦
}
export type Tuning = keyof typeof TUNINGS

/** 搜索来的城市按坐标定一种，同一个地方每次都一样 */
export function tuningOf({ tuning, center }: City): Tuning {
  const names = Object.keys(TUNINGS) as Tuning[]
  return tuning ?? names[Math.floor(Math.abs(center[0] * 7 + center[1] * 13)) % names.length]
}

/** 这种调弦里 low 到 high 之间的所有音 */
export function scaleOf(tuning: Tuning, low: number, high: number): number[] {
  const classes = new Set(TUNINGS[tuning].map((midi) => midi % 12))
  return Array.from({ length: high - low + 1 }, (_, i) => low + i).filter((midi) => classes.has(midi % 12))
}
