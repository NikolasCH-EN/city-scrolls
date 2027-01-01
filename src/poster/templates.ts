import type { Stage } from '../scene/stage'
import { isHan } from '../data/cities'
import type { PosterData } from './data'
import { carve, legend } from './signet'

export interface Template {
  id: 'scroll' | 'album' | 'fan'
  width: number
  height: number
  picture: [width: number, height: number]
  draw: (ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, data: PosterData) => void
  credit: [x: number, y: number, align: CanvasTextAlign, maxWidth: number, color: string]
}

export const FONT = '"Noto Serif SC", "Songti SC", SimSun, serif'
export const DARK = '#2c2520'
export const PAPER = '#f5eedd'

/** 竖排一行字，x 为字的中线。放不下就缩小。返回末尾的 y */
function column(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxHeight: number, spacing = 1.12) {
  const letters = [...text]
  const step = (c: string) => (c === ' ' ? 0.6 : 1) * spacing
  const length = letters.reduce((s, c) => s + step(c), 0)
  const fitted = Math.min(size, maxHeight / length)
  ctx.font = `600 ${fitted}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let top = y
  for (const c of letters) {
    ctx.fillText(c, x, top + (step(c) * fitted) / 2)
    top += step(c) * fitted
  }
  return top
}

/** 外文横躺着写，竖着摞起来的拉丁字母不好认 */
function sideways(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxHeight: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.PI / 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${size}px ${FONT}`
  const fitted = Math.min(size, (size * maxHeight) / ctx.measureText(text).width)
  ctx.font = `600 ${fitted}px ${FONT}`
  ctx.fillText(text, 0, 0)
  const length = ctx.measureText(text).width
  ctx.restore()
  return y + length
}
export const write: typeof column = (ctx, text, ...rest) => (isHan(text) ? column : sideways)(ctx, text, ...rest)

/** 印章：最多四字，两列，自右向左 */
export function seal(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, [background, color]: [string, string]) {
  const letters = [...text].slice(0, 4)
  const columns = letters.length > 2 ? 2 : 1
  const rows = Math.ceil(letters.length / columns)
  const [w, h] = [columns * size * 1.05 + size * 0.4, rows * size * 1.05 + size * 0.4]
  ctx.fillStyle = background
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y, w, h, size * 0.14)
  ctx.fill()
  ctx.fillStyle = color
  ctx.font = `600 ${size}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  letters.forEach((c, i) => {
    const col = columns - 1 - Math.floor(i / rows)
    ctx.fillText(c, x + (col - (columns - 1) / 2) * size * 1.05, y + size * 0.2 + ((i % rows) + 0.5) * size * 1.05)
  })
  return y + h
}

export function fill(ctx: CanvasRenderingContext2D, color: string | CanvasGradient, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

/** 绫子的暗花：错开的小菱形 */
export function brocade(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.strokeStyle = 'rgb(255 255 255 / 0.16)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  for (let j = 0, row = 0; j < h + 44; j += 22, row++)
    for (let i = (row % 2) * 32; i < w + 64; i += 64)
      for (const r of [9, 17]) {
        ctx.moveTo(x + i, y + j - r * 0.62)
        ctx.lineTo(x + i + r, y + j)
        ctx.lineTo(x + i, y + j + r * 0.62)
        ctx.lineTo(x + i - r, y + j)
        ctx.closePath()
      }
  ctx.stroke()
  ctx.restore()
}

/** 盖私章，x、y 是左下角 */
function stamp(ctx: CanvasRenderingContext2D, d: PosterData, x: number, y: number, size: number, colors: [string, string]) {
  const made = d.signet && carve(d.signet, size, colors, colors === d.colors.onPicture ? d.colors.paper : undefined)
  if (made) ctx.drawImage(made, x, y - size)
}

/** 自己家楼顶上的小签，x、y 是签脚 */
function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, [background, color]: [string, string]) {
  const upright = isHan(text)
  ctx.font = `600 ${size}px ${FONT}`
  const [w, h] = upright ? [size * 1.5, size * (text.length * 1.12 + 0.6)] : [ctx.measureText(text).width + size * 0.9, size * 1.6]
  const top = y - size * 1.5 - h
  ctx.fillStyle = background
  ctx.fillRect(x - size * 0.05, y - size * 1.5, size * 0.1, size * 1.5)
  ctx.beginPath()
  ctx.roundRect(x - w / 2, top, w, h, size * 0.14)
  ctx.fill()
  ctx.fillStyle = color
  if (upright) return void column(ctx, text, x, top + size * 0.3, size, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, top + h / 2)
}

/** 直接题在画上的字，周围衬一圈画面底色 */
function onPicture(ctx: CanvasRenderingContext2D, d: PosterData, draw: () => void) {
  ctx.save()
  ctx.shadowColor = d.colors.paper
  ctx.shadowBlur = 30
  ctx.fillStyle = d.colors.ink
  for (let i = 0; i < 3; i++) draw() // 叠几遍，衬底更实
  ctx.restore()
}

const scroll: Template = {
  id: 'scroll',
  width: 2000,
  height: 3800,
  picture: [1640, 2560],
  credit: [1000, 3560, 'center', 1500, 'rgb(255 255 255 / 0.82)'],
  draw(ctx, picture, d) {
    const [w, h] = this.picture
    const [x, y] = [180, 640]
    fill(ctx, '#e9e4da', 0, 0, this.width, this.height)
    fill(ctx, d.colors.silk, 60, 60, 1880, 3620)
    brocade(ctx, 60, 60, 1880, 3620)
    // 天头的两条惊燕
    for (const s of [-1, 1]) fill(ctx, 'rgb(255 255 255 / 0.5)', 1000 + s * 310 - 22, 60, 44, 580)
    fill(ctx, PAPER, x - 16, y - 16, w + 32, h + 32)
    ctx.drawImage(picture, x, y)
    // 天杆和轴头
    fill(ctx, '#3b2a20', 40, 40, 1920, 34)
    fill(ctx, '#3b2a20', 20, 3650, 1960, 76)
    for (const cx of [20, 1980]) {
      ctx.fillStyle = '#5b3a26'
      ctx.beginPath()
      ctx.roundRect(cx - 20, 3636, 40, 104, 10)
      ctx.fill()
    }
    let end = 0
    onPicture(ctx, d, () => {
      end = write(ctx, d.title, x + w - 150, y + 90, 190, 1100)
      const notes = [d.english && d.subtitle, d.when.vertical, d.term?.vertical, d.weather?.vertical].filter((s) => typeof s === 'string')
      notes.forEach((text, i) => write(ctx, text, x + w - 310 - i * 80, y + 100, 52, 1000))
    })
    end = seal(ctx, d.seals[0], x + w - 150, end + 36, 66, d.colors.onPicture)
    seal(ctx, d.seals[1], x + w - 150, end + 22, 48, d.colors.onPicture)
    stamp(ctx, d, x + 64, y + h - 64, 168, d.colors.onPicture)
  },
}

const album: Template = {
  id: 'album',
  width: 3200,
  height: 2000,
  picture: [1960, 1680],
  credit: [2640, 1868, 'center', 800, '#6a5f52'],
  draw(ctx, picture, d) {
    fill(ctx, d.colors.silk, 0, 0, this.width, this.height)
    brocade(ctx, 0, 0, this.width, this.height)
    fill(ctx, PAPER, 100, 100, 3000, 1800)
    ctx.drawImage(picture, 160, 160)
    stamp(ctx, d, 224, 1776, 168, d.colors.onPicture)
    // 右页：界栏里竖排题记
    const lines = [d.title, d.subtitle, d.when.vertical, d.term?.vertical ?? '', d.coords.vertical, d.weather?.vertical ?? '', d.style.vertical].filter(Boolean)
    const [left, right, top, bottom] = [2240, 3040, 160, 1710]
    ctx.strokeStyle = d.colors.onPaper[0]
    ctx.globalAlpha = 0.45
    ctx.lineWidth = 3
    ctx.strokeRect(left, top, right - left, bottom - top)
    const first = 260
    const columns = Math.max(5, lines.length - 1)
    const width = (right - left - first) / columns
    ctx.beginPath()
    for (let i = 0; i < columns; i++) {
      ctx.moveTo(right - first - i * width, top)
      ctx.lineTo(right - first - i * width, bottom)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.fillStyle = DARK
    let end = 0
    lines.forEach((text, i) => {
      const x = i ? right - first - (i - 0.5) * width : right - first / 2
      const last = write(ctx, text, x, top + 60, i ? 54 : 190, i ? 1450 : 1150)
      if (!i) end = last
    })
    end = seal(ctx, d.seals[0], right - first / 2, end + 50, 74, d.colors.onPaper)
    seal(ctx, d.seals[1], right - first / 2, end + 26, 52, d.colors.onPaper)
  },
}

const fan: Template = {
  id: 'fan',
  width: 2400,
  height: 2800,
  picture: [2040, 2040],
  credit: [1200, 2716, 'center', 2100, '#6a5f52'],
  draw(ctx, picture, d) {
    fill(ctx, PAPER, 0, 0, this.width, this.height)
    const [cx, cy, r] = [1200, 1160, 1020]
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(picture, cx - r, cy - r)
    ctx.restore()
    ctx.strokeStyle = '#5b3a26'
    ctx.lineWidth = 20
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = DARK
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = `600 150px ${FONT}`
    const width = Math.min(1000, ctx.measureText(d.title).width)
    ctx.fillText(d.title, 200, 2520, 1000)
    ctx.font = `600 48px ${FONT}`
    ctx.fillText(d.subtitle, 206, 2610, 1000)
    ctx.textAlign = 'right'
    const notes = [d.when.horizontal, d.coords.horizontal, d.term?.horizontal, [d.weather?.horizontal, d.style.horizontal].filter(Boolean).join('　')].filter((s) => s !== undefined)
    notes.forEach((text, i) => ctx.fillText(text, 2200, 2610 - (notes.length - 1 - i) * 70, 900))
    seal(ctx, d.seals[0], 206 + width + 90, 2390, 58, d.colors.onPaper)
    stamp(ctx, d, 206 + width + 150, 2532, 136, d.colors.onPaper)
  },
}

export const TEMPLATES = [scroll, album, fan]

/** 网页字体不会因为画布用到而自动下载，绘制前要先加载；加载失败就用系统字体 */
export async function loadFonts(d: PosterData) {
  if (d.pair) await loadFonts(d.pair.other)
  const written = [d.when, d.term, d.coords, d.weather, d.style, d.pair?.apart].flatMap((w) => (w ? [w.vertical, w.horizontal] : []))
  const signet = d.signet ? (legend(d.signet.text)?.lines ?? []) : []
  await document.fonts.load(`600 100px ${FONT}`, [d.title, d.place, d.subtitle, ...d.seals, ...d.credits, ...written, ...signet, d.home ?? ''].join('')).catch(() => {})
}

/** found 表示自己家标在图上了；这个角度看不到时为 false */
export async function makePoster(stage: Stage, template: Template, d: PosterData): Promise<{ blob: Blob; found: boolean }> {
  await loadFonts(d)
  const { picture, home } = stage.capture(...template.picture, d.home !== undefined)
  if (home && d.home) label(picture.getContext('2d')!, d.home, home.x * picture.width, home.y * picture.height, picture.height * 0.016, d.colors.onPicture)
  const canvas = document.createElement('canvas')
  canvas.width = template.width
  canvas.height = template.height
  const ctx = canvas.getContext('2d')!
  template.draw(ctx, picture, d)

  const [x, y, align, maxWidth, color] = template.credit
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 28px ${FONT}`
  const rows = maxWidth > 2000 ? [d.credits.slice(0, 2), d.credits.slice(2)].map((row) => row.join('　')) : d.credits
  rows.forEach((line, i) => ctx.fillText(line, x, y - (rows.length - 1 - i) * 38, maxWidth))

  return { blob: await toBlob(canvas), found: home !== null }
}

export async function toBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.94))
  if (!blob) throw new Error('图片过大，浏览器无法导出')
  return blob
}
