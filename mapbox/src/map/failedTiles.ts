import type { Map as MapboxMap } from 'mapbox-gl'

export interface TileId {
  source: string
  z: number
  x: number
  y: number
}

const failed = new Map<string, TileId>()
const key = ({ source, z, x, y }: TileId) => `${source}/${z}/${x}/${y}`

export const markFailed = (id: TileId) => failed.set(key(id), id)
export const markLoaded = (id: TileId) => failed.delete(key(id))
export const forgetFailed = () => failed.clear()

const lng = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const lat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/** 当前画面里是否有加载失败的建筑瓦片 */
export function hasHoles(map: MapboxMap): boolean {
  const bounds = map.getBounds()
  if (!bounds) return failed.size > 0
  const minZoom = Math.floor(map.getZoom()) - 1
  return [...failed.values()].some(
    ({ source, z, x, y }) =>
      // 地形瓦片层级本来就更低，不按层级排除
      (source === 'dem' || z >= minZoom) &&
      lng(x, z) < bounds.getEast() &&
      lng(x + 1, z) > bounds.getWest() &&
      lat(y + 1, z) < bounds.getNorth() &&
      lat(y, z) > bounds.getSouth(),
  )
}
