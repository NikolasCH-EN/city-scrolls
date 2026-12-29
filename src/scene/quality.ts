const SLOW_FRAME = 24 // 毫秒，约 42 帧/秒
const WINDOW = 1200 // 每次判断所用的时长
const GAIN = 0.9 // 帧间隔至少缩短到原来的这个比例，才算有效
const SMOOTH_FRAME = 18 // 快过这个，说明显卡有余力
const STEPS = [1, 0.8, 0.65, 0.52, 0.42]

/**
 * 连续偏慢就逐级降低清晰度。降了却没有变快，说明瓶颈不在显卡（例如省电模式锁在 30 帧），退回一级并不再尝试。
 * 顺畅了一段时间就试着恢复一级（例如占用显卡的游戏已经关掉）；每恢复一次，下次要等更久，免得来回变。
 */
export class Quality {
  scale = 1
  private step = 0
  private time = 0
  private frames = 0
  private before: number | null = null // 上次降级之前的帧间隔
  private settled = false
  private calm = 0 // 降级后连续顺畅的时长
  private patience = 20_000

  /** 每帧调用；清晰度变化时返回 true */
  tick(delta: number): boolean {
    if (delta > 1000) return false // 间隔过长多半是切到了后台
    this.time += delta
    this.frames++
    if (this.time < WINDOW || this.frames < 4) return false
    const { time } = this
    const interval = time / this.frames
    this.reset()
    if (this.before !== null && interval > this.before * GAIN) {
      this.settled = true
      this.before = null
      return this.set(this.step - 1)
    }
    this.before = null
    this.calm = interval < SMOOTH_FRAME ? this.calm + time : 0
    if (this.step > 0 && this.calm > this.patience) {
      this.patience *= 3
      this.settled = false
      return this.set(this.step - 1)
    }
    if (this.settled || interval < SLOW_FRAME || this.step === STEPS.length - 1) return false
    this.before = interval
    return this.set(this.step + 1)
  }

  /** 加载和切换时的卡顿不算数 */
  reset() {
    this.time = this.frames = 0
  }

  private set(step: number) {
    this.step = step
    this.calm = 0
    this.scale = STEPS[step]
    return true
  }
}
