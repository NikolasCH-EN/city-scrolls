import type { Atmosphere } from '../api/weather'
import type { Studio } from './studio'

/** 各种声音的大小，0~1 */
export interface Scenery {
  rain: number
  water: number
  wind: number
}

const LOOP = 7 // 循环一遍的秒数

/** 一段首尾相接的噪声 */
function noise(context: BaseAudioContext, make: () => () => number) {
  const { sampleRate } = context
  const [length, seam] = [sampleRate * LOOP, Math.round(sampleRate * 0.5)]
  const buffer = context.createBuffer(2, length, sampleRate)
  for (let c = 0; c < 2; c++) {
    const next = make()
    const raw = Float32Array.from({ length: length + seam }, next)
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) {
      const t = i / seam
      data[i] = t < 1 ? raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t) : raw[i]
    }
  }
  return buffer
}
const white = () => () => Math.random() * 2 - 1
const brown = () => {
  let v = 0
  return () => (v = v * 0.985 + (Math.random() * 2 - 1) * 0.13)
}

/** 雨点：许多极短的滴答，音高各不相同 */
function drops(context: BaseAudioContext) {
  const { sampleRate } = context
  const buffer = context.createBuffer(2, sampleRate * LOOP, sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let n = 0; n < 1100; n++) {
      const start = Math.floor(Math.random() * data.length)
      const pitch = 900 + Math.random() ** 2 * 4200
      const loud = 0.03 + Math.random() ** 5 * 0.3
      const fade = sampleRate * (0.002 + Math.random() * 0.007)
      for (let i = 0; i < fade * 6; i++)
        data[(start + i) % data.length] += Math.sin((i / sampleRate) * pitch * Math.PI * 2) * Math.exp(-i / fade) * loud
    }
  }
  return buffer
}

/** 由天气和水面算出各种声音的大小；wind 是风速（km/h），手动选天气时没有 */
export function sceneryOf({ kind, strength }: Atmosphere, wet: number, wind: number | null): Scenery {
  const breeze = wind ?? { clear: 8, rain: 18, snow: 14, fog: 3 }[kind]
  const hush = kind === 'snow' ? 0.45 : 1 // 下雪天四周都静
  return {
    rain: kind === 'rain' ? 0.35 + strength * 0.65 : 0,
    water: Math.min(1, wet * 4) * hush,
    wind: Math.min(1, 0.12 + breeze / 45) * hush,
  }
}

/** 环境声：雨、江水、风 */
export class Ambience {
  private readonly master: GainNode
  private readonly gains: Record<keyof Scenery, GainNode>

  constructor(private readonly studio: Studio) {
    const { context, out } = studio
    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(out)
    const channel = () => {
      const gain = context.createGain()
      gain.gain.value = 0
      gain.connect(this.master)
      return gain
    }
    this.gains = { rain: channel(), water: channel(), wind: channel() }

    const play = (buffer: AudioBuffer, volume: number, to: AudioNode, filters: [type: BiquadFilterType, frequency: number, q: number][], rate = 1) => {
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.playbackRate.value = rate
      const chain = filters.map(([type, frequency, q]) => {
        const filter = context.createBiquadFilter()
        Object.assign(filter, { type })
        filter.frequency.value = frequency
        filter.Q.value = q
        return filter
      })
      const gain = context.createGain()
      gain.gain.value = volume
      const parts: AudioNode[] = [source, ...chain, gain]
      parts.slice(1).forEach((part, i) => parts[i].connect(part))
      gain.connect(to)
      source.start()
      return { gain, chain }
    }
    /** 让一个参数缓缓起伏。几个周期互不成倍数，听不出重复 */
    const sway = (param: AudioParam, depth: number, periods: number[]) => {
      for (const period of periods) {
        const wave = context.createOscillator()
        wave.frequency.value = 1 / period
        const amount = context.createGain()
        amount.gain.value = depth / periods.length
        wave.connect(amount).connect(param)
        wave.start()
      }
    }
    const [hiss, rumble] = [noise(context, white), noise(context, brown)]
    play(hiss, 0.085, this.gains.rain, [['highpass', 900, 0.4], ['lowpass', 7000, 0.4]])
    play(drops(context), 0.55, this.gains.rain, [])
    // 江水：低沉的底子，加上一下一下拍岸
    play(rumble, 0.5, this.gains.water, [['lowpass', 420, 0.3]])
    sway(play(hiss, 0.035, this.gains.water, [['bandpass', 750, 0.6]], 0.8).gain.gain, 0.03, [5.3, 7.9])
    const wind = play(hiss, 0.16, this.gains.wind, [['bandpass', 380, 1.1], ['lowpass', 1400, 0.4]], 0.6)
    sway(wind.gain.gain, 0.12, [6.7, 11.3, 17.9])
    sway(wind.chain[0].frequency, 170, [9.1, 14.7])
  }

  set(scenery: Scenery) {
    const { currentTime } = this.studio.context
    for (const [name, gain] of Object.entries(this.gains)) gain.gain.setTargetAtTime(scenery[name as keyof Scenery], currentTime, 0.7)
  }

  /** 整体的大小：0 是关，听琴时压低 */
  set volume(value: number) {
    this.master.gain.setTargetAtTime(value, this.studio.context.currentTime, 0.5)
  }
}
