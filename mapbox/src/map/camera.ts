import { LngLat } from 'mapbox-gl'
import type { City } from '../data/cities'
import { view } from './mapInstance'
import { dissolve } from './transition'

const NEARBY = 30_000 // 米

export const cameraFor = (city: City) => ({ center: city.center, bearing: city.bearing, zoom: VIEWS.skyline.zoom, pitch: VIEWS.skyline.pitch })

let flights = 0 // 切换城市的次数，用来判断是否已被下一次取代
let landing: keyof typeof VIEWS | null = null // 正在切换城市时，推近后要停在哪个视角

/** 切换城市。change 负责更新界面状态，与镜头跳转同时发生 */
export async function flyToCity(city: City, change: () => void) {
  const { map } = view
  const target = cameraFor(city)
  const flight = ++flights
  landing = null
  if (!map || map.getCenter().distanceTo(LngLat.convert(city.center)) < NEARBY) {
    change()
    map?.flyTo({ ...target, duration: 2500 })
    return
  }
  // 跨城市连续飞行会加载沿途所有层级的瓦片（每次 500 块以上），触发 Mapbox 限速。
  // 所以直接切到目标上空，画面溶解的同时环绕推近。
  landing = 'skyline'
  await dissolve(() => {
    change()
    map.stop()
    map.jumpTo({ ...target, zoom: 15.1, pitch: 66, bearing: target.bearing - 25 })
  })
  if (flight !== flights) return
  const { zoom, pitch } = VIEWS[landing]
  landing = null
  map.easeTo({ ...target, zoom, pitch, duration: 5000, easing: (t) => 1 - (1 - t) ** 3 })
}

export const VIEWS = {
  overview: { name: '俯瞰', zoom: 14.5, pitch: 50 },
  skyline: { name: '天际线', zoom: 15.4, pitch: 73 },
  street: { name: '低空', zoom: 16.5, pitch: 80 },
}

export function goToView(id: keyof typeof VIEWS) {
  if (landing) {
    landing = id
    return
  }
  const { zoom, pitch } = VIEWS[id]
  view.map?.easeTo({ zoom, pitch, duration: 2200 })
}

const ORBIT_SPEED = 3 // 度/秒

/** 绕当前中心缓慢旋转；用户一操作地图就调用 onInterrupt。返回停止函数 */
export function startOrbit(onInterrupt: () => void): () => void {
  const { map } = view
  if (!map) return () => {}
  let last = performance.now()
  let frame = requestAnimationFrame(function turn(now) {
    // 镜头正在切换城市或视角时先让它走完
    if (!map.isEasing()) map.setBearing(map.getBearing() + (ORBIT_SPEED * Math.min(now - last, 100)) / 1000)
    last = now
    frame = requestAnimationFrame(turn)
  })
  const canvas = map.getCanvasContainer()
  const events = ['mousedown', 'wheel', 'touchstart'] as const
  events.forEach((e) => canvas.addEventListener(e, onInterrupt, { passive: true }))
  return () => {
    cancelAnimationFrame(frame)
    events.forEach((e) => canvas.removeEventListener(e, onInterrupt))
  }
}
