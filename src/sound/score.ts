import { HALF, type Handscroll } from '../scene/handscroll'
import type { Stroke } from './guqin'
import { scaleOf, TUNINGS, type Tuning } from './tuning'

// 把天际线读成一支曲子：长卷每 32 米一拍，拍子里最高的那栋楼拨响一根弦，楼越高音越高。
// 结构照古琴曲的习惯：泛音起，泛音收，中间散音和按音相间。

export const TOWER = 5 // 每栋楼五个数：x、z、楼顶的高度、楼自身高多少、是不是地标
const BEAT = 32
const MARGIN = 260 // 两端留白处不出声
const EDGE = 5 // 开头和结尾各有几个泛音

export interface Note extends Stroke {
  at: number // 在画卷上的位置（米），自右向左递减
  top: [x: number, y: number, z: number]
  strength: number
  grand: boolean // 地标：滚拂之后双弦齐响
}

export function compose(towers: Float32Array, scroll: Handscroll, tuning: Tuning): Note[] {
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
  const scale = scaleOf(tuning, 41, 74)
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
      midi: scale[Math.min(scale.length - 1, Math.floor(rank * scale.length))],
      touch: 'stopped',
      strength: 0.42 + rank * 0.35 + (beat % 4 === 0 ? 0.15 : 0),
      grand,
    })
  }
  notes.forEach((note, i) => finger(note, i, notes, tuning))
  chime(notes.slice(0, EDGE), tuning)
  chime(notes.slice(Math.max(EDGE, notes.length - EDGE)), tuning)
  return notes
}

/** 卷首和卷尾的泛音。城边的楼都矮，和全城比会挤在同一个音上，所以只在这几栋之间比高低 */
function chime(notes: Note[], tuning: Tuning) {
  const scale = scaleOf(tuning, 62, 77)
  const plain = notes.filter((n) => !n.grand)
  plain
    .toSorted((a, b) => a.top[1] - b.top[1])
    .forEach((note, i) => Object.assign(note, { touch: 'harmonic', midi: scale[Math.round((i / Math.max(1, plain.length - 1)) * (scale.length - 1))] }))
}

/** 定指法：这个音用哪种音色，左手怎么动 */
function finger(note: Note, i: number, notes: Note[], tuning: Tuning) {
  const open = TUNINGS[tuning]
  const [before, after] = [notes[i - 1], notes[i + 1]]
  const rest = after ? Math.round((note.at - after.at) / BEAT) : 8 // 离下一个音几拍
  const partner = open.find((s) => note.midi - s >= 12 && [0, 7].includes((note.midi - s) % 12))
  if (note.grand) {
    Object.assign(note, { from: -2, sway: true, bass: partner, sweep: open.toReversed() })
    return
  }
  if (i < EDGE || i >= notes.length - EDGE) return // 见 chime
  if (note.midi >= 70) {
    note.touch = 'harmonic'
    return
  }
  // 同一个音连着弹时，一散一按，音色有变化
  if (open.includes(note.midi) && before?.midi !== note.midi) {
    note.touch = 'open'
    return
  }
  if (before && before.midi !== note.midi && i % 3) note.from = before.midi < note.midi ? -2 : 2
  if (rest >= 3) {
    // 后面空得久，就让余音走到邻近的音上去
    const near = scaleOf(tuning, note.midi - 4, note.midi + 4)
    const up = after ? after.midi > note.midi : false
    const target = up ? near.find((m) => m > note.midi) : near.findLast((m) => m < note.midi)
    if (target) note.glide = target - note.midi
  } else if (rest === 2) note.sway = true
  if ((Math.abs(note.at) / BEAT) % 4 < 1 && note.midi >= 53) note.bass = partner
}
