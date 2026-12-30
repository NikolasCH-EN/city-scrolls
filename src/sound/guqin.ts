import type { Studio } from './studio'

/** 古琴的三种音色：散音是空弦，低沉悠长；按音是左手按着弦，可以滑动；泛音是左手轻点一下弦，清亮如铃 */
export type Touch = 'open' | 'stopped' | 'harmonic'

/** 弹一下 */
export interface Stroke {
  midi: number
  touch: Touch
  from?: number // 从差几个半音的地方滑进来：负数是绰（自下而上），正数是注（自上而下）
  glide?: number // 走手音：弹完以后带着余音滑到差几个半音的地方
  brief?: boolean // 很快止住，不留长余音
  sway?: boolean // 吟猱：余音里左手轻轻摇动
  bass?: number // 撮：另一根空弦一起响
  sweep?: number[] // 滚拂：先从这些弦上一扫而过
}

const LONGEST = 6.5 // 秒
const SWEEP = 0.06 // 滚拂时相邻两根弦隔多久

const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const ratio = (semitones: number) => 2 ** (semitones / 12)

/** 一小段噪声在弦上来回反射，每次反射磨掉一点高音（Karplus–Strong 算法）。ring 是余音多少秒 */
function vibrate(f: number, rate: number, ring: number, burst: (i: number, period: number) => number): Float32Array {
  const damp = 0.24
  const keep = 10 ** (-3 / (f * ring))
  const period = rate / f - damp
  const whole = Math.floor(period)
  const part = period - whole
  const [now, before, earlier] = [keep * (1 - damp) * (1 - part), keep * ((1 - damp) * part + damp * (1 - part)), keep * damp * part]
  const pad = whole + 2
  const out = new Float32Array(Math.round(rate * LONGEST) + pad)
  for (let i = pad; i < out.length; i++) {
    out[i] = burst(i - pad, whole) + now * out[i - whole] + before * out[i - whole - 1] + earlier * out[i - whole - 2]
  }
  return out.subarray(pad)
}

/** 一根弦拨响以后的声音 */
export function string(midi: number, touch: Touch, rate: number): Float32Array<ArrayBuffer> {
  const f = frequencyOf(midi)
  const out = new Float32Array(Math.round(rate * LONGEST))
  if (touch === 'harmonic') {
    // 泛音里几乎只有前几个分音，高的先散去
    ;[1, 0.4, 0.17, 0.08, 0.03].forEach((level, n) => {
      const ring = (6 / (1 + n * 0.55)) * (220 / f) ** 0.3
      const [turn, fall] = [2 * Math.PI * f * (n + 1), -6.9 / ring]
      for (let i = 0; i < out.length; i++) out[i] += level * Math.sin((turn * i) / rate) * Math.exp((fall * i) / rate) * Math.min(1, i / (rate * 0.003))
    })
  } else {
    // 丝弦：指肉带一点指甲，在弦长七分之一处拨。按着的弦余音短一些
    const ring = (touch === 'open' ? 13 : 10) * (110 / f) ** 0.3
    const noise: number[] = []
    let soft = 0
    const strike = (i: number, period: number) => {
      if (i > period) return 0
      noise.push((soft += (Math.random() * 2 - 1 - soft) * (touch === 'open' ? 0.42 : 0.34)))
      const pick = Math.max(1, Math.round(period / 7))
      return noise[i] - (i >= pick ? noise[i - pick] : 0)
    }
    // 弦在竖直和水平两个方向上振动，快慢差一丝，余音因此微微起伏
    const main = vibrate(f, rate, ring, strike)
    const side = vibrate(f * ratio(0.02), rate, ring * 0.6, (i, period) => (i > period ? 0 : (noise[i] ?? 0)))
    for (let i = 0; i < out.length; i++) out[i] = main[i] + side[i] * 0.35
  }
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  const fade = rate * 1.5
  // 指甲碰弦的一声轻响
  const nail = touch === 'harmonic' ? 0.05 : 0.1
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i] / peak + nail * (Math.random() * 2 - 1) * Math.exp(-i / (rate * 0.003))) * Math.min(1, (out.length - i) / fade)
  }
  return out
}

const kept = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

function bufferOf(context: BaseAudioContext, name: string, make: () => Float32Array<ArrayBuffer>) {
  const known = kept.get(context) ?? new Map<string, AudioBuffer>()
  kept.set(context, known)
  let buffer = known.get(name)
  if (!buffer) {
    const data = make()
    buffer = context.createBuffer(1, data.length, context.sampleRate)
    buffer.copyToChannel(data, 0)
    known.set(name, buffer)
  }
  return buffer
}

const stringOf = (context: BaseAudioContext, midi: number, touch: Touch) => bufferOf(context, `${touch} ${midi}`, () => string(midi, touch, context.sampleRate))

/** 提前把要用的弦都算好，每次只算一根，免得弹的时候来不及 */
export function prepare({ context }: Studio, strokes: Stroke[]) {
  const needed = new Map<string, () => void>()
  const need = (midi: number, touch: Touch) => needed.set(`${touch} ${midi}`, () => stringOf(context, midi, touch))
  for (const { midi, touch, bass, sweep } of strokes) {
    need(midi, touch)
    for (const open of [bass ?? [], sweep ?? []].flat()) need(open, 'open')
  }
  const jobs = [...needed.values()]
  const next = () => {
    jobs.shift()?.()
    if (jobs.length) setTimeout(next, 8)
  }
  next()
}

/** 弹一下。strength 0~1，when 是什么时刻出声 */
export function play(studio: Studio, stroke: Stroke, strength: number, when: number) {
  const { midi, touch, bass, sweep } = stroke
  sweep?.forEach((string, i) => pluck(studio, { midi: string, touch: 'open', brief: true }, strength * (0.24 + 0.03 * i), when + i * SWEEP))
  const start = when + (sweep ? (sweep.length + 1) * SWEEP : 0)
  if (bass) pluck(studio, { midi: bass, touch: 'open' }, strength * 0.75, start)
  pluck(studio, { ...stroke, midi, touch }, strength, start)
}

function pluck({ context, out, room }: Studio, { midi, touch, from, glide, sway, brief }: Stroke, strength: number, when: number) {
  const source = context.createBufferSource()
  source.buffer = stringOf(context, midi, touch)
  const { playbackRate: pitch } = source
  if (from) {
    pitch.setValueAtTime(ratio(from), when)
    pitch.exponentialRampToValueAtTime(1, when + 0.15)
  }
  let settled = when + 0.3
  let base = 1
  if (glide) {
    settled = when + 0.8
    base = ratio(glide)
    pitch.setValueAtTime(1, when + 0.45)
    pitch.exponentialRampToValueAtTime(base, settled)
    rub(context, out, strength, when + 0.45, settled)
  }
  if (sway || glide) {
    // 低音摇得宽而慢（猱），高音窄而快（吟）
    const [half, depth] = midi < 53 ? [0.14, 0.014] : [0.1, 0.009]
    pitch.setValueAtTime(base, settled)
    for (let i = 1; i <= 12; i++) pitch.linearRampToValueAtTime(base * (1 + (i % 2 ? 1 : -1) * depth * (1 - i / 12)), settled + i * half)
  }

  // 琴身：桐木面板在两处共鸣
  const wood = [[190, 5], [430, 3]].map(([frequency, gain]) => {
    const filter = context.createBiquadFilter()
    filter.type = 'peaking'
    filter.frequency.value = frequency
    filter.Q.value = 0.9
    filter.gain.value = gain
    return filter
  })
  // 刚弹时亮，随后变得温润
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  const bright = touch === 'harmonic' ? 6000 : 1500 + strength * 3000
  tone.frequency.setValueAtTime(bright, when)
  tone.frequency.exponentialRampToValueAtTime(touch === 'harmonic' ? 3000 : 850, when + 1.6)
  const level = context.createGain()
  level.gain.value = strength * { open: 0.5, stopped: 0.48, harmonic: 0.16 }[touch]
  if (brief) level.gain.setTargetAtTime(0, when + 0.15, 0.45)
  source.connect(wood[0]).connect(wood[1]).connect(tone).connect(level)
  level.connect(out)
  level.connect(room)
  source.start(when)
}

/** 走手时手指擦过琴弦的沙沙声 */
function rub(context: BaseAudioContext, out: AudioNode, strength: number, from: number, to: number) {
  const source = context.createBufferSource()
  source.buffer = bufferOf(context, 'rub', () => Float32Array.from({ length: context.sampleRate }, () => Math.random() * 2 - 1))
  const band = context.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1300
  band.Q.value = 0.8
  const level = context.createGain()
  level.gain.setValueAtTime(0, from)
  level.gain.linearRampToValueAtTime(strength * 0.014, (from + to) / 2)
  level.gain.linearRampToValueAtTime(0, to)
  source.connect(band).connect(level).connect(out)
  source.start(from, 0, to - from)
}
