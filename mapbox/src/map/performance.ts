import type { Map as MapboxMap } from 'mapbox-gl'
import { isForced, lowerPixelRatio, raisePixelRatio } from './pixelRatio'

const SLOW_FRAME = 24 // 毫秒，约 42 帧/秒
const WINDOW = 1500 // 每次判断所用的时长
const GAIN = 0.87 // 帧间隔至少缩短到原来的这个比例，才算有效
const MAX_FAILURES = 2

/**
 * 画面持续变化时测帧数，偏慢就降低渲染精度。
 * 降了却没有变快，说明瓶颈不在显卡（例如省电模式把帧率锁在 30），就恢复原样。
 * 返回停止函数。
 */
export function keepSmooth(map: MapboxMap): () => void {
  let frame = 0
  let lastRender = 0
  let last = 0
  let time = 0
  let frames = 0
  let before: number | null = null // 上次降低精度之前的帧间隔，等待验证效果
  let failures = 0

  const judge = (interval: number) => {
    if (before !== null && interval > before * GAIN) {
      failures++
      raisePixelRatio(map)
      before = null
      return
    }
    before = interval > SLOW_FRAME && failures < MAX_FAILURES && lowerPixelRatio(map) ? interval : null
  }
  // 用浏览器的帧回调计时：慢慢拖动时地图本来就画得少，不能算卡
  const tick = (now: number) => {
    const delta = now - last
    last = now
    if (performance.now() - lastRender > 1000) {
      frame = 0
      return
    }
    frame = requestAnimationFrame(tick)
    // 加载瓦片时的卡顿是暂时的；间隔过长多半是切到了后台
    if (delta < 1000 && !isForced() && map.areTilesLoaded()) {
      time += delta
      frames++
    }
    if (time < WINDOW) return
    const interval = time / frames // 卡顿时帧间隔常常一短一长，取中位数会漏掉
    time = frames = 0
    judge(interval)
  }
  const start = () => {
    lastRender = performance.now()
    if (frame) return
    last = lastRender
    time = frames = 0
    frame = requestAnimationFrame(tick)
  }
  map.on('render', start)
  return () => {
    map.off('render', start)
    cancelAnimationFrame(frame)
  }
}
