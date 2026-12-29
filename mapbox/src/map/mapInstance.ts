import mapboxgl, { type Map, type MapOptions } from 'mapbox-gl'
import { provideFacades } from './facades'
import type { Scene } from './themes'

// Mapbox 按 new Map 次数计费，所以实例放在 React 之外，组件卸载时只摘下容器、不销毁。
export const view: { map: Map | null; scene: Scene | null; ready: boolean } = { map: null, scene: null, ready: false }

let container: HTMLDivElement | null = null

export function attachMap(host: HTMLElement, token: string, options: Omit<MapOptions, 'container'>): Map {
  if (!container) {
    container = document.createElement('div')
    container.className = 'h-full w-full'
  }
  host.append(container)
  if (view.map) {
    view.map.resize()
    return view.map
  }
  mapboxgl.accessToken = token
  const map = new mapboxgl.Map({ ...options, container, attributionControl: false })
  map.addControl(new mapboxgl.AttributionControl({ compact: false, customAttribution: ['部分楼高为估算', '天气 Open-Meteo'] }))
  map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }))
  provideFacades(map)
  view.map = map
  return map
}

export function detachMap() {
  container?.remove()
}

// 热更新会丢掉单例，改这个文件时直接整页刷新
if (import.meta.hot) import.meta.hot.accept(() => location.reload())
