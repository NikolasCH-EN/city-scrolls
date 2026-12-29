import type { Map as MapboxMap } from 'mapbox-gl'

// Mapbox 只读取 window.devicePixelRatio，没有公开的设置方法，所以临时覆盖它来控制渲染精度
const original = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
const real = () => (original?.get ? (original.get.call(window) as number) : 1)

const MAX_RATIO = 2
const LOWEST = 0.75
const STEP = 0.8
let scale = 1
let forced: number | null = null

const adaptive = () => Math.max(LOWEST, Math.min(MAX_RATIO, real()) * scale)

Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => forced ?? adaptive() })

/** 截图时强制使用指定精度；传 null 恢复 */
export function forcePixelRatio(ratio: number | null) {
  forced = ratio
}
export const isForced = () => forced !== null

// 容器尺寸不变时 resize() 会直接返回，不重读精度，所以先让宽度差 1px 再复原
function refresh(map: MapboxMap) {
  const { style } = map.getContainer()
  style.width = 'calc(100% - 1px)'
  map.resize()
  style.width = ''
  map.resize()
}

/** 降低一级渲染精度，已到最低时返回 false */
export function lowerPixelRatio(map: MapboxMap): boolean {
  if (adaptive() <= LOWEST) return false
  scale *= STEP
  refresh(map)
  return true
}

/** 撤销上一次降低 */
export function raisePixelRatio(map: MapboxMap) {
  scale = Math.min(1, scale / STEP)
  refresh(map)
}
