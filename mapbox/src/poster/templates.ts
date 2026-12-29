export const WIDTH = 2400
export const HEIGHT = 3200

export interface PosterData {
  title: string
  latin: string
  country: string
  coords: string
  date: string
  time: string
  weather: string // 可为空
  elevation: string // 可为空
  theme: string
}

export interface Template {
  id: string
  name: string
  map: { x: number; y: number; width: number; height: number }
  draw: (ctx: CanvasRenderingContext2D, map: HTMLCanvasElement, data: PosterData) => void
  credit: { color: string; x: number; y: number }
}

const INK = '#1b1d1f'
const PAPER = '#f7f7f5'
const BLUE = '#1d4f91'
const SANS = '"Geist Variable", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif'
const DISPLAY = '"Noto Serif SC", "Songti SC", SimSun, serif'

/** 网页字体不会因为画布用到而自动下载，绘制前要先加载 */
export const loadFonts = (d: PosterData) =>
  Promise.all([document.fonts.load(`600 100px ${DISPLAY}`, d.title), document.fonts.load(`40px ${SANS}`)]).catch(() => {}) // 加载失败就用系统字体

/** 写一行字，超出 maxWidth 时缩小字号。返回实际字号 */
function line(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, font: string, maxWidth: number) {
  const style = font === DISPLAY ? '600 ' : ''
  ctx.font = `${style}${size}px ${font}`
  const fitted = Math.min(size, (size * maxWidth) / ctx.measureText(text).width || size)
  ctx.font = `${style}${fitted}px ${font}`
  ctx.fillText(text, x, y)
  return fitted
}

const facts = (d: PosterData) => [d.coords, [d.date, d.time].join('  '), d.weather, d.elevation && `海拔 ${d.elevation}`].filter(Boolean)

const magazine: Template = {
  id: 'magazine',
  name: '杂志',
  map: { x: 0, y: 0, width: WIDTH, height: 2380 },
  credit: { color: INK, x: 140, y: 3110 },
  draw(ctx, map, d) {
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.drawImage(map, 0, 0)
    ctx.fillStyle = INK
    line(ctx, d.title, 128, 2700, 270, DISPLAY, 1240)
    line(ctx, [d.latin, d.country].filter(Boolean).join('，'), 140, 2820, 56, SANS, 1200)
    ctx.fillRect(1460, 2480, 3, 420)
    facts(d).forEach((text, i) => line(ctx, text, 1520, 2530 + i * 84, 44, SANS, 740))
    line(ctx, `风格 ${d.theme}`, 1520, 2530 + facts(d).length * 84, 44, SANS, 740)
  },
}

const blueprint: Template = {
  id: 'blueprint',
  name: '蓝图',
  map: { x: 110, y: 110, width: 2180, height: 2480 },
  credit: { color: '#ffffff', x: 150, y: 3050 },
  draw(ctx, map, d) {
    const { x, y, width, height } = this.map
    ctx.fillStyle = BLUE
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    // 灰度化后与蓝色滤色混合：暗部变蓝，亮部保持白
    ctx.drawImage(map, x, y)
    ctx.globalCompositeOperation = 'saturation'
    ctx.fillStyle = '#808080'
    ctx.fillRect(x, y, width, height)
    // 与自身叠加一次，拉开明暗
    ctx.globalCompositeOperation = 'overlay'
    ctx.drawImage(ctx.canvas, x, y, width, height, x, y, width, height)
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = BLUE
    ctx.fillRect(x, y, width, height)
    ctx.globalCompositeOperation = 'source-over'

    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 4
    ctx.strokeRect(x, y, width, HEIGHT - 220)
    ctx.beginPath()
    ctx.moveTo(x, y + height)
    ctx.lineTo(x + width, y + height)
    ctx.moveTo(1340, y + height)
    ctx.lineTo(1340, HEIGHT - 110)
    const cells = [
      ['坐标', d.coords],
      ['时间', `${d.date}  ${d.time}`],
      ['天气', d.weather || '无数据'],
      ['海拔', d.elevation || '无数据'],
      ['风格', d.theme],
    ]
    const step = (HEIGHT - 110 - y - height) / cells.length
    cells.slice(1).forEach((_, i) => {
      ctx.moveTo(1340, y + height + step * (i + 1))
      ctx.lineTo(x + width, y + height + step * (i + 1))
    })
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    cells.forEach(([label, value], i) => {
      const base = y + height + step * i + step / 2 + 14
      line(ctx, label, 1380, base, 34, SANS, 100)
      line(ctx, value, 1510, base, 40, SANS, 740)
    })
    line(ctx, d.title, 142, 2830, 200, DISPLAY, 1120)
    line(ctx, [d.latin, d.country].filter(Boolean).join('，'), 150, 2930, 48, SANS, 1120)
  },
}

const minimal: Template = {
  id: 'minimal',
  name: '留白',
  map: { x: 260, y: 260, width: 1880, height: 1880 },
  credit: { color: INK, x: 260, y: 2960 },
  draw(ctx, map, d) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.drawImage(map, this.map.x, this.map.y)
    ctx.fillStyle = INK
    line(ctx, d.title, 254, 2340, 120, DISPLAY, 1100)
    line(ctx, [d.latin, d.country].filter(Boolean).join('，'), 260, 2420, 44, SANS, 1100)
    ctx.textAlign = 'right'
    facts(d).forEach((text, i) => line(ctx, text, 2140, 2270 + i * 62, 36, SANS, 700))
    ctx.textAlign = 'left'
  },
}

export const TEMPLATES = [magazine, blueprint, minimal]

export function render(template: Template, map: HTMLCanvasElement, logo: HTMLImageElement, data: PosterData & { estimated: boolean }): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')!
  template.draw(ctx, map, data)

  // 署名是 Mapbox、OpenStreetMap、Open-Meteo 的使用条件，所有模板都必须保留
  const { x, y, height } = template.map
  const logoHeight = 76
  ctx.drawImage(logo, x + 36, y + height - logoHeight - 32, (logoHeight * logo.width) / logo.height, logoHeight)
  ctx.fillStyle = template.credit.color
  const credit = ['© Mapbox © OpenStreetMap', data.weather && '天气 Open-Meteo', data.estimated && '部分建筑高度为估算']
  line(ctx, credit.filter(Boolean).join('　'), template.credit.x, template.credit.y, 32, SANS, 1130)
  return canvas
}
