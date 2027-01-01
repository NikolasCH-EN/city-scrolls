import type { City } from '../data/cities'
import { buildCity } from './buildings'
import { loadCity, paintRoofs } from './data'
import { canopyOf } from './flight'
import { bringLife } from './life'
import { buildTerrain, heightAt, plantTrees } from './terrain'

// 下载和建模都在后台线程做，换城市时画面不会卡住
export interface Request {
  city: City
  modest: boolean // 手机等内存较小的设备，减少细节
}

async function make({ city, modest }: Request) {
  const data = await loadCity(city.center, modest ? 2048 : 4096)
  const height = buildTerrain(data, modest ? 380 : 560)
  const at = heightAt(height)
  const { stats, rest, towers, roofs, ...buildings } = buildCity(data, city, at, modest ? 500_000 : 1_500_000)
  paintRoofs(data.nearMask, rest)
  return {
    height,
    buildings,
    stats,
    towers,
    wet: data.wet,
    peak: buildings.info.reduce((top, v, i) => ((i % 4 === 1 || i % 4 === 2) && v > top ? v : top), 0),
    canopy: canopyOf(buildings.position),
    life: bringLife(data, at, roofs, modest),
    trees: plantTrees(data, at, modest ? 7_000 : 18_000),
    nearMask: data.nearMask.transferToImageBitmap(),
    farMask: data.farMask.transferToImageBitmap(),
  }
}
export type Model = Awaited<ReturnType<typeof make>>
export type Reply = { model: Model } | { error: string }

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const model = await make(data)
    const { height, trees, nearMask, farMask, buildings: b, life, canopy } = model
    const reply: Reply = { model }
    self.postMessage(reply, {
      transfer: [height.buffer, canopy.buffer, trees.buffer, nearMask, farMask, b.position.buffer, b.normal.buffer, b.info.buffer, b.cables.buffer, life.traffic.position.buffer, life.traffic.road.buffer, life.traffic.index.buffer],
    })
  } catch (e) {
    const reply: Reply = { error: e instanceof Error ? e.message : String(e) }
    self.postMessage(reply)
  }
}
