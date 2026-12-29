import type { ErrorEvent, MapSourceDataEvent } from 'mapbox-gl'
import { useEffect, useRef } from 'react'
import { cameraFor } from './camera'
import { forgetFailed, hasHoles, markFailed, markLoaded, type TileId } from './failedTiles'
import { attachMap, detachMap } from './mapInstance'
import { keepSmooth } from './performance'
import {
  addLandmarks,
  buildingStats,
  onLandmarksError,
  onLandmarksLoad,
  onStyleLoad,
  reloadStyle,
  syncScene,
  type BuildingStats,
} from './scene'
import { buildStyle, type Scene } from './themes'

const RATE_LIMIT_WAIT = 60_000 // Mapbox 按分钟限速
const QUIET = 400 // 画面停下多久后才做统计
const PATIENCE = 2000 // 换城市后一直在环绕时，最多等这么久就统计一次

// 瓦片事件都带 tile 和 sourceId，但类型定义没有完整写出
function tileIdOf(e: object): TileId | null {
  const { tile, sourceId = '' } = e as { tile?: { tileID: { canonical: Omit<TileId, 'source'> } }; sourceId?: string }
  if (!tile) return null
  const { z, x, y } = tile.tileID.canonical
  return { source: sourceId, z, x, y }
}

interface Props {
  token: string
  scene: Scene
  onStats: (stats: BuildingStats | null) => void
  onError: (message: string | null) => void
  onReady: () => void
}

export default function MapView({ token, scene, onStats, onError, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const inspection = useRef<{ soon: () => void; need: () => void }>(null)

  // 只在挂载时运行；之后的变化由下面的 syncScene 处理
  useEffect(() => {
    let map: ReturnType<typeof attachMap>
    try {
      // 高分屏本身足够细腻，抗锯齿只在普通屏上开
      const antialias = window.devicePixelRatio < 1.5
      map = attachMap(host.current!, token, { style: buildStyle(scene), ...cameraFor(scene.city), antialias })
    } catch (e) {
      onError(`地图启动失败：${e instanceof Error ? e.message : e}`)
      onReady()
      return
    }
    let broken = false // 错误提示正在显示
    let fatal = false // 样式或数据源本身加载失败，只有重新加载样式才能恢复
    let retry: ReturnType<typeof setTimeout> | undefined
    let review: ReturnType<typeof setTimeout> | undefined

    const clearError = () => {
      broken = false
      clearTimeout(retry)
      retry = undefined
      onError(null)
    }
    // 统计要遍历所有建筑，只在画面静止后做一次。环绕时每帧都会推迟它，所以必须做的那次设有期限
    let deadline = Infinity
    const inspectSoon = () => {
      clearTimeout(review)
      review = setTimeout(inspect, Math.max(0, Math.min(QUIET, deadline - performance.now())))
    }
    const needInspection = () => {
      deadline = performance.now() + PATIENCE
      inspectSoon()
    }
    const inspect = () => {
      if (!map.areTilesLoaded() || (map.isMoving() && performance.now() < deadline)) {
        review = setTimeout(inspect, QUIET)
        return
      }
      deadline = broken ? performance.now() + PATIENCE : Infinity
      if (broken && !fatal && !hasHoles(map)) clearError()
      const stats = buildingStats()
      onStats(broken && stats?.count === 0 ? null : stats)
      onReady()
      if (!broken) addLandmarks()
    }
    const handleStyle = () => {
      fatal = false
      forgetFailed()
      clearError()
      onStyleLoad()
      needInspection()
    }
    const handleOnline = () => {
      if (broken) reloadStyle()
    }
    const handleError = (e: ErrorEvent) => {
      const { status, message } = e.error as Error & { status?: number }
      const tile = tileIdOf(e)
      // 原始信息里的网址带有 token，不能直接显示
      console.error('Mapbox:', message.replace(/access_token=[^&\s"')]+/g, 'access_token=***'))
      // 地标自带的数据源出错时地图照常可用，不打扰用户
      const { style } = e as { style?: unknown }
      if (style && style !== map.style) return onLandmarksError()
      const badToken = /access token/i.test(message)
      if (tile) markFailed(tile)
      else fatal = true
      broken = true
      onReady()
      needInspection()
      if (status === 401 || status === 403 || badToken) onError('token 无效或不允许在此网址使用')
      else if (status === 429) {
        onError('Mapbox 请求过于频繁，约 1 分钟后自动重试')
        retry ??= setTimeout(reloadStyle, RATE_LIMIT_WAIT)
      } else onError(status ? `地图数据加载失败（HTTP ${status}），请稍后再试` : '地图数据加载失败，请检查网络')
    }
    const handleTile = (e: MapSourceDataEvent) => {
      const tile = tileIdOf(e)
      if (!tile) return
      markLoaded(tile)
      inspectSoon()
    }
    const resize = new ResizeObserver(() => map.resize())
    resize.observe(host.current!)
    const stopMeasuring = keepSmooth(map)
    inspection.current = { soon: inspectSoon, need: needInspection }
    map.on('style.load', handleStyle)
    map.on('style.import.load' as 'style.load', onLandmarksLoad)
    map.on('moveend', inspectSoon)
    map.on('error', handleError)
    map.on('sourcedata', handleTile)
    window.addEventListener('online', handleOnline)
    return () => {
      clearTimeout(retry)
      clearTimeout(review)
      resize.disconnect()
      stopMeasuring()
      map.off('style.load', handleStyle)
      map.off('style.import.load' as 'style.load', onLandmarksLoad)
      map.off('moveend', inspectSoon)
      map.off('error', handleError)
      map.off('sourcedata', handleTile)
      window.removeEventListener('online', handleOnline)
      detachMap()
    }
  }, [])

  useEffect(() => {
    syncScene(scene)
    inspection.current?.soon()
  }, [scene])
  useEffect(() => inspection.current?.need(), [scene.city])

  return <div ref={host} className="absolute inset-0" />
}
