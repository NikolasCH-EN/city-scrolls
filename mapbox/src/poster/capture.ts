import { hasHoles } from '../map/failedTiles'
import { view } from '../map/mapInstance'
import { forcePixelRatio } from '../map/pixelRatio'
import { settled, snapshot } from '../map/transition'

const TIMEOUT = 20_000

/**
 * 按目标像素尺寸重绘当前画面并截图，画面中心和视角不变。
 * 直接复用同一个地图，提高像素密度重绘，不会多计一次 Mapbox 加载。
 * inspect 在截图画面还没恢复时执行，用来读取画面内的信息。
 */
export async function captureMap<T>(width: number, height: number, inspect: () => T) {
  const { map } = view
  if (!map || !view.ready) throw new Error('地图还没有加载好')
  const container = map.getContainer()
  const cssHeight = Math.min(container.clientHeight, (container.clientWidth * height) / width)

  // 镜头还在推近时先等它停下
  if (map.isEasing()) await new Promise((resolve) => map.once('moveend', resolve))
  // 重绘期间地图尺寸会变，用当前画面盖住
  const cover = await snapshot(map)
  cover.className = 'map-dissolve'
  container.parentElement!.append(cover)
  container.style.width = `${(cssHeight * width) / height}px`
  container.style.height = `${cssHeight}px`
  forcePixelRatio(height / cssHeight)
  try {
    map.resize()
    await settled(map, TIMEOUT)
    if (hasHoles(map)) throw new Error('部分地图数据没有加载成功，请稍后重试')
    return { canvas: await snapshot(map, width, height), extra: inspect() }
  } finally {
    forcePixelRatio(null)
    container.style.width = ''
    container.style.height = ''
    map.resize()
    map.once('render', () => cover.remove())
    map.triggerRepaint()
  }
}

/** 取出页面上 Mapbox 标志的图形，条款要求导出的图片必须带它 */
export async function mapboxLogo(): Promise<HTMLImageElement> {
  const element = document.querySelector('.mapboxgl-ctrl-logo')
  const url = element && getComputedStyle(element).backgroundImage.match(/^url\("(.*)"\)$/s)?.[1]
  if (!url) throw new Error('找不到 Mapbox 标志')
  const image = new Image()
  image.src = url.replace(/\\"/g, '"')
  await image.decode()
  return image
}
