import type { Map as MapboxMap } from 'mapbox-gl'
import { isEstimated } from './buildingHeight'
import { view } from './mapInstance'
import { buildStyle, environment, LANDMARKS, landmarkConfig, landmarkImport, layers, type Scene } from './themes'

export interface BuildingStats {
  count: number
  tallest: number
  estimated: number // 高度为估算值的比例，0~1
}

// 地标样式加载期间 Mapbox 禁止修改光照等属性，否则抛错
let landmarks: 'none' | 'loading' | 'ready' | 'failed' = 'none'

// 三种风格共用同一份瓦片，只改外观，切换时不重新下载。
// 值没变时 Mapbox 会自行跳过，所以每次全量设置即可。
function apply(map: MapboxMap, scene: Scene) {
  const env = environment(scene)
  map.setLights(env.lights)
  map.setFog(env.fog)
  map.setRain(env.rain)
  map.setSnow(env.snow)
  if (Boolean(map.getTerrain()) !== Boolean(scene.city.terrain))
    map.setTerrain(scene.city.terrain ? { source: 'dem', exaggeration: 1 } : null)
  for (const layer of layers(scene))
    for (const [name, value] of Object.entries(layer.paint ?? {}))
      map.setPaintProperty(layer.id, name as never, value as never)
  if (landmarks === 'ready')
    for (const [name, value] of Object.entries(landmarkConfig(scene))) map.setConfigProperty(LANDMARKS, name, value)
}

/** 让地图与 scene 一致；可重复调用 */
export function syncScene(scene: Scene) {
  view.scene = scene
  if (!view.map || !view.ready) return
  // 地标还没加载完就先撤下，画面静止后 addLandmarks 会重新叠加
  if (landmarks === 'loading') removeLandmarks('none')
  try {
    apply(view.map, scene)
  } catch (e) {
    console.error('地图外观更新失败', e) // 地图出错不应拖垮整个界面
  }
}

export function onStyleLoad() {
  view.ready = true
  if (view.scene) syncScene(view.scene)
}

/** 基础画面出来之后再叠加地标，加载失败也不影响地图使用 */
export function addLandmarks() {
  const { map, scene, ready } = view
  if (!map || !scene || !ready || landmarks !== 'none') return
  // Standard 自带地形，平坦的城市要明确关掉
  if (!scene.city.terrain) map.setTerrain(null)
  landmarks = 'loading'
  map.addImport(landmarkImport(scene))
}

export function onLandmarksLoad() {
  if (landmarks === 'loading') landmarks = 'ready'
}

function removeLandmarks(next: 'none' | 'failed') {
  landmarks = next
  view.map?.removeImport(LANDMARKS)
}

/** 地标样式加载失败时必须移除，否则 Mapbox 会一直认为样式没有加载完 */
export function onLandmarksError() {
  if (landmarks === 'loading') removeLandmarks('failed')
}

/** 加载失败后重试。复用同一个 Map，不会多计一次加载 */
export function reloadStyle() {
  if (!view.map || !view.scene) return location.reload() // 地图没能启动，只能整页重来
  view.ready = false
  landmarks = 'none'
  // 类型定义把字体选项误标为必填，实际不传时沿用默认值
  view.map.setStyle(buildStyle(view.scene), { diff: false } as Parameters<MapboxMap['setStyle']>[1])
}

/** 当前画面的建筑统计。要遍历所有可见建筑，很慢，不能逐帧调用 */
export function buildingStats(): BuildingStats | null {
  const { map, ready } = view
  if (!map || !ready) return null
  // 同一栋楼会被瓦片切成多块，按 id 去重
  const buildings = new Map<string | number, { height: number; estimated: boolean }>()
  for (const f of map.queryRenderedFeatures({ layers: ['buildings'] }))
    buildings.set(f.id ?? JSON.stringify(f.geometry), {
      height: Number(f.properties?.height) || 0,
      estimated: isEstimated(f.properties),
    })
  const all = [...buildings.values()]
  return {
    count: all.length,
    tallest: all.reduce((max, b) => Math.max(max, b.height), 0),
    estimated: all.filter((b) => b.estimated).length / (all.length || 1),
  }
}
