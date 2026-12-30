import { HALF, type Handscroll } from '../scene/handscroll'
import { SCALE } from './guqin'

// 把天际线读成一支曲子：长卷每 32 米一拍，拍子里最高的那栋楼拨响一根弦，楼越高音越高。

export const TOWER = 5 // 每栋楼五个数：x、z、楼顶的高度、楼自身高多少、是不是地标
const BEAT = 32
const MARGIN = 260 // 两端留白处不出声

export interface Note {
  at: number // 在画卷上的位置（米），自右向左递减
  top: [x: number, y: number, z: number]
  midi: number
  strength: number
  grand: boolean // 地标：低八度的弦一起响，再滑音
}

export function compose(towers: Float32Array, scroll: Handscroll): Note[] {
  const { axis } = scroll
  const beats = Math.floor(((HALF - MARGIN) * 2) / BEAT)
  const tallest = new Int32Array(beats).fill(-1)
  const heightOf = (beat: number) => (tallest[beat] >= 0 ? towers[tallest[beat] + 3] : 0)
  for (let i = 0; i < towers.length; i += TOWER) {
    const beat = Math.floor((HALF - MARGIN - (towers[i] * axis.x + towers[i + 1] * axis.z)) / BEAT)
    if (beat < 0 || beat >= beats || !scroll.shows(towers[i], towers[i + 2], towers[i + 1])) continue
    // 地标优先：旁边有更高的普通楼也让它先响
    const weight = (n: number) => towers[n + 3] + towers[n + 4] * 1000
    if (tallest[beat] < 0 || weight(i) > weight(tallest[beat])) tallest[beat] = i
  }
  const ranked = Array.from(tallest.keys(), heightOf).filter(Boolean).sort((a, b) => a - b)
  if (!ranked.length) return []
  const notes: Note[] = []
  for (let beat = 0; beat < beats; beat++) {
    const i = tallest[beat]
    if (i < 0) continue
    const [x, z, y, height] = towers.subarray(i, i + 4)
    const grand = towers[i + 4] > 0 && !(beat && tallest[beat - 1] >= 0 && towers[tallest[beat - 1] + 4] > 0)
    // 只有冒出头的楼才出声，其余留白；每四拍的头一拍放宽
    const peak = height > heightOf(beat - 1) && height >= heightOf(beat + 1)
    const rank = ranked.findIndex((h) => h >= height) / ranked.length
    if (!grand && !peak && !(beat % 4 === 0 && rank > 0.45)) continue
    notes.push({
      at: HALF - MARGIN - (beat + 0.5) * BEAT,
      top: [x, y, z],
      midi: SCALE[Math.min(SCALE.length - 1, Math.floor(rank * SCALE.length))],
      strength: 0.42 + rank * 0.35 + (beat % 4 === 0 ? 0.15 : 0),
      grand,
    })
  }
  return notes
}
