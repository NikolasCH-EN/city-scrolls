import { buildingStats } from '../map/scene'
import { captureMap, mapboxLogo } from './capture'
import { loadFonts, render, type PosterData, type Template } from './templates'

// 截图会临时改变地图尺寸，同一时间只能有一个。
// 队列放在模块里：对话框关掉再打开时，上一次截图可能还没结束。
let queue: Promise<unknown> = Promise.resolve()

export function makePoster(template: Template, data: PosterData, signal: AbortSignal): Promise<Blob> {
  const task = queue.then(async () => {
    signal.throwIfAborted()
    const { canvas, extra: stats } = await captureMap(template.map.width, template.map.height, buildingStats)
    const [logo] = await Promise.all([mapboxLogo(), loadFonts(data)])
    const poster = render(template, canvas, logo, { ...data, estimated: Boolean(stats?.estimated) })
    const blob = await new Promise<Blob | null>((done) => poster.toBlob(done, 'image/png'))
    if (!blob) throw new Error('图片过大，浏览器无法导出')
    return blob
  })
  queue = task.catch(() => {})
  return task
}
