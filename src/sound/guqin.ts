import type { Studio } from './studio'

/** 古琴正调的五声音阶（宫商角徵羽），由低到高，数字是 MIDI 音高 */
export const SCALE = [48, 50, 53, 55, 57, 60, 62, 65, 67, 69, 72]
const LONGEST = 6.5 // 秒

const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** 一根弦的振动：一小段噪声在弦上来回反射，每次反射磨掉一点高音（Karplus–Strong 算法） */
export function string(midi: number, rate: number): Float32Array<ArrayBuffer> {
  const f = frequencyOf(midi)
  const ring = 9 * (110 / f) ** 0.4 // 余音多少秒，低音更长
  const damp = 0.24
  const keep = 10 ** (-3 / (f * ring))
  const period = rate / f - damp
  const whole = Math.floor(period)
  const part = period - whole
  const out = new Float32Array(Math.round(rate * LONGEST))
  // 拨弦：指肉触弦，声音偏软；在弦长七分之一处拨，去掉一组泛音
  const pick = Math.max(1, Math.round(period / 7))
  let soft = 0
  const burst = Float32Array.from({ length: whole + 1 }, () => (soft += (Math.random() * 2 - 1 - soft) * 0.42))
  for (let i = 0; i < out.length; i++) {
    const strike = i <= whole ? burst[i] - (i >= pick ? burst[i - pick] : 0) : 0
    const at = (n: number) => (n >= 0 ? out[n] : 0)
    const a = at(i - whole) * (1 - part) + at(i - whole - 1) * part
    const b = at(i - whole - 1) * (1 - part) + at(i - whole - 2) * part
    out[i] = strike + keep * (a * (1 - damp) + b * damp)
  }
  const fade = rate * 0.4
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * Math.min(1, (out.length - i) / fade)
  return out
}

const strings = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>()

function stringOf(context: BaseAudioContext, midi: number) {
  const known = strings.get(context) ?? new Map<number, AudioBuffer>()
  strings.set(context, known)
  let buffer = known.get(midi)
  if (!buffer) {
    buffer = context.createBuffer(1, Math.round(context.sampleRate * LONGEST), context.sampleRate)
    buffer.copyToChannel(string(midi, context.sampleRate), 0)
    known.set(midi, buffer)
  }
  return buffer
}

/** 拨一根弦。strength 0~1；slide 表示从低处滑上来（绰），再轻轻吟几下 */
export function pluck({ context, out, room }: Studio, midi: number, strength: number, when: number, slide = false) {
  const source = context.createBufferSource()
  source.buffer = stringOf(context, midi)
  if (slide) {
    source.playbackRate.setValueAtTime(0.945, when)
    source.playbackRate.exponentialRampToValueAtTime(1, when + 0.13)
    for (let i = 0; i < 10; i++) source.playbackRate.linearRampToValueAtTime(1 + (i % 2 ? -1 : 1) * 0.005 * (1 - i / 10), when + 0.45 + i * 0.1)
  }
  // 琴身：桐木的共鸣，高音收一收；轻拨更闷
  const body = context.createBiquadFilter()
  Object.assign(body, { type: 'peaking' })
  body.frequency.value = 210
  body.Q.value = 0.9
  body.gain.value = 5
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 1400 + strength * 3200
  const level = context.createGain()
  level.gain.value = 0.5 * strength
  source.connect(body).connect(tone).connect(level)
  level.connect(out)
  level.connect(room)
  source.start(when)
}
