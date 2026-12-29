import type { Map as MapboxMap } from 'mapbox-gl'
import { view } from './mapInstance'

const FADE = 700
const MIN_WAIT = 160 // 留给 React 把新状态同步到地图

/** 等瓦片加载完并多渲染几帧，让光影稳定 */
export function settled(map: MapboxMap, timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = performance.now()
    let frames = 0
    const finish = (error?: Error) => {
      clearTimeout(timer)
      map.off('render', check)
      if (error) reject(error)
      else resolve()
    }
    const check = () => {
      frames = map.areTilesLoaded() ? frames + 1 : 0
      if (frames >= 4 && performance.now() - start > MIN_WAIT) finish()
      else map.triggerRepaint()
    }
    const timer = setTimeout(() => finish(new Error('地图加载超时')), timeout)
    map.on('render', check)
    map.triggerRepaint()
  })
}

/** 复制当前画面。画布内容只在渲染的那一刻可读，所以必须在 render 事件里同步复制 */
export function snapshot(map: MapboxMap, width?: number, height?: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve) => {
    map.once('render', () => {
      const source = map.getCanvas()
      const copy = document.createElement('canvas')
      copy.width = width ?? source.width
      copy.height = height ?? source.height
      copy.getContext('2d')!.drawImage(source, 0, 0, copy.width, copy.height)
      resolve(copy)
    })
    map.triggerRepaint()
  })
}

let overlay: HTMLCanvasElement | null = null
let latest = 0

/**
 * 定住旧画面，执行 change，等新画面就绪后溶解过去；开始溶解时返回。
 * 期间又开始新的过渡时，由新的那次负责溶解。
 */
export async function dissolve(change: () => void, timeout = 6000): Promise<void> {
  const { map } = view
  if (!map || !view.ready || document.hidden) {
    change()
    return
  }
  const id = ++latest
  if (!overlay) {
    const frame = await snapshot(map)
    if (!overlay) {
      overlay = frame
      overlay.className = 'map-dissolve'
      // 放在控件下面，标志和署名始终可见
      map.getContainer().querySelector('.mapboxgl-control-container')!.before(overlay)
    }
  }
  overlay?.getAnimations().forEach((a) => a.cancel()) // 上一次过渡还没淡完，重新定住
  change()
  await settled(map, timeout).catch(() => {}) // 网络慢时也不能一直停在旧画面
  if (id !== latest || !overlay) return
  const fading = overlay
  fading.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in-out' }).finished.then(
    () => {
      fading.remove()
      if (overlay === fading) overlay = null
    },
    () => {},
  )
}
