// 所有声音都在浏览器里实时算出来，不用下载素材

export interface Studio {
  context: BaseAudioContext
  out: AudioNode // 直接出声
  room: AudioNode // 先进混响，像在一间空屋子里
}

export function buildStudio(context: BaseAudioContext): Studio {
  const limiter = context.createDynamicsCompressor()
  Object.assign(limiter.threshold, { value: -10 })
  limiter.ratio.value = 8
  limiter.connect(context.destination)
  const out = context.createGain()
  out.gain.value = 0.9
  out.connect(limiter)

  const length = Math.round(context.sampleRate * 2.2)
  const impulse = context.createBuffer(2, length, context.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c)
    let soft = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      soft += (Math.random() * 2 - 1 - soft) * (0.55 - 0.45 * t) // 越往后越闷
      data[i] = soft * (1 - t) ** 3.2
    }
  }
  const reverb = context.createConvolver()
  reverb.buffer = impulse
  const wet = context.createGain()
  wet.gain.value = 0.32
  reverb.connect(wet).connect(limiter)
  return { context, out, room: reverb }
}

let live: (Studio & { context: AudioContext }) | null = null
let resting: ReturnType<typeof setTimeout> | undefined // 没有声音要放了，等余音散去就停下

/** 浏览器只允许在点击之后出声，所以第一次用到时才打开 */
export function openStudio(): Studio {
  if (!live) {
    const context = new AudioContext()
    live = { ...buildStudio(context), context }
    // 切到别的标签页就安静
    document.addEventListener('visibilitychange', () => void (document.hidden || resting !== undefined ? context.suspend() : context.resume()))
  }
  clearTimeout(resting)
  resting = undefined
  void live.context.resume()
  return live
}

/** 声音都关掉以后停止计算，省电 */
export function restStudio() {
  if (!live) return
  const { context } = live
  clearTimeout(resting)
  resting = setTimeout(() => void context.suspend(), 8000)
}
