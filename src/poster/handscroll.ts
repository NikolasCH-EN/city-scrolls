import { HALF, HEAD, MELT, REACH, SPAN, TAIL, TALL } from '../scene/handscroll'
import { TEXT } from '../i18n'
import type { Stage } from '../scene/stage'
import type { PosterData } from './data'
import { carve } from './signet'
import { brocade, DARK, fill, FONT, loadFonts, PAPER, seal, toBlob, write } from './templates'

// 引首、拖尾在网页上和导出的图里用同一套画法。长度都按画心高度 h 的比例来

const STRIP = 0.07 // 画心两侧的隔水
const ROD = 0.045 // 轴杆

function rod(ctx: CanvasRenderingContext2D, x: number, h: number) {
  const width = h * ROD
  const wood = ctx.createLinearGradient(x, 0, x + width, 0)
  ;['#2c1c13', '#7a5236', '#4a2f1f', '#22150e'].forEach((c, i) => wood.addColorStop(i / 3, c))
  ctx.fillStyle = wood
  ctx.fillRect(x, 0, width, h)
}

/** 洒金的纸：碎金箔零星散开，每次位置相同 */
function paper(ctx: CanvasRenderingContext2D, x: number, w: number, h: number) {
  fill(ctx, PAPER, x, 0, w, h)
  ctx.fillStyle = 'rgb(196 154 72 / 0.38)'
  for (let i = 0; i < 90; i++) {
    const [a, b, c] = [12.9898, 78.233, 37.719].map((k) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1)
    const size = h * (0.002 + c * c * 0.006)
    ctx.fillRect(x + a * (w - size), b * (h - size), size, size * (0.6 + c * 0.6))
  }
}

function silk(ctx: CanvasRenderingContext2D, d: PosterData, x: number, w: number, h: number) {
  fill(ctx, d.colors.silk, x, 0, w, h)
  brocade(ctx, x, 0, w, h)
}

/** 右端：城市名和印章，最右是收卷的轴杆 */
export function drawHead(ctx: CanvasRenderingContext2D, d: PosterData, h: number) {
  const w = (h * HEAD) / TALL
  const [left, right] = [h * STRIP, w - h * ROD]
  silk(ctx, d, 0, left, h)
  paper(ctx, left, right - left, h)
  rod(ctx, right, h)
  ctx.fillStyle = DARK
  if (d.pair) {
    // 两座城名并排，右边先读
    ;[d, d.pair.other].forEach((city, i) => {
      ctx.fillStyle = DARK
      const x = left + (right - left) * (0.76 - i * 0.44)
      const end = write(ctx, city.title, x, h * (0.11 + i * 0.1), h * 0.145, h * 0.5)
      if (city.subtitle) write(ctx, city.subtitle, x - h * 0.115, h * (0.13 + i * 0.1), h * 0.032, h * 0.6)
      seal(ctx, city.seals[0], x, end + h * 0.03, h * 0.038, d.colors.onPaper)
    })
    return
  }
  const x = left + (right - left) * 0.6
  const end = write(ctx, d.title, x, h * 0.11, h * 0.2, h * 0.56)
  if (d.subtitle) write(ctx, d.subtitle, x - h * 0.2, h * 0.13, h * 0.042, h * 0.7)
  const next = seal(ctx, d.seals[0], x, end + h * 0.035, h * 0.05, d.colors.onPaper)
  seal(ctx, d.seals[1], x, next + h * 0.018, h * 0.034, d.colors.onPaper)
}

/** 左端：题记和数据来源 */
export function drawTail(ctx: CanvasRenderingContext2D, d: PosterData, h: number) {
  const w = (h * TAIL) / TALL
  const [left, right] = [h * ROD, w - h * STRIP]
  rod(ctx, 0, h)
  paper(ctx, left, right - left, h)
  silk(ctx, d, right, w - right, h)
  ctx.fillStyle = DARK
  const dated = (city: PosterData, place: string) => `${city.english ? `${place}, ` : `${city.title} `}${city.when.vertical}`
  const notes = d.pair
    ? [dated(d, d.pair.own), dated(d.pair.other, d.pair.other.place), d.pair.apart.vertical, d.style.vertical]
    : [d.when, d.term, d.coords, d.weather, d.style].filter((n) => n !== null).map((n) => n.vertical)
  notes.forEach((n, i) => write(ctx, n, right - h * (0.09 + i * 0.085), h * 0.1, h * 0.044, h * 0.68))
  const last = right - h * (0.09 + notes.length * 0.085)
  const end = seal(ctx, d.seals[1], last, h * 0.1, h * 0.036, d.colors.onPaper)
  const signet = d.signet && carve(d.signet, h * 0.085, d.colors.onPaper)
  if (signet) {
    ctx.save()
    ctx.translate(last, end + h * 0.03)
    // 外文的章是横的，和题记一样躺着盖
    const lying = signet.width > signet.height * 1.1
    if (lying) ctx.rotate(Math.PI / 2)
    ctx.drawImage(signet, lying ? 0 : -signet.width / 2, lying ? -signet.height / 2 : 0)
    ctx.restore()
  }
  // 署名是数据的使用条件，不能省
  ctx.fillStyle = '#6a5f52'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 ${h * 0.017}px ${FONT}`
  const credits = d.japanese ? [...d.credits, TEXT[d.english ? 'en' : 'zh'].japanNotice] : d.credits
  credits.forEach((line, i) => ctx.fillText(line, left + h * 0.04, h * (0.965 - (credits.length - 1 - i) * 0.025), right - left - h * 0.08))
}

/** 整卷画成一张超宽图 */
export async function makeHandscroll(stage: Stage, partner: Stage | null, d: PosterData, h: number): Promise<Blob> {
  await loadFonts(d)
  const metre = h / TALL
  const right = stage.captureScroll(h, partner ? -REACH : -HALF)
  const picture = partner ? document.createElement('canvas') : right
  if (partner) {
    // 左边那座城的右端渐渐化开，叠在右边那座城上
    const left = partner.captureScroll(h, -HALF, REACH)
    const c = left.getContext('2d')!
    const fade = c.createLinearGradient(left.width - MELT * 2 * metre, 0, left.width, 0)
    fade.addColorStop(0, '#000')
    fade.addColorStop(1, 'transparent')
    c.globalCompositeOperation = 'destination-in'
    fill(c, fade, 0, 0, left.width, h)
    picture.width = Math.round((HALF * 2 + SPAN) * metre)
    picture.height = h
    const joined = picture.getContext('2d')
    if (!joined) throw new Error('图片过大，浏览器无法导出')
    joined.drawImage(right, picture.width - right.width, 0)
    joined.drawImage(left, 0, 0)
  }
  const [head, tail, band] = [(h * HEAD) / TALL, (h * TAIL) / TALL, h * 0.06]
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(tail + picture.width + head)
  canvas.height = Math.round(h + band * 2)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('图片过大，浏览器无法导出')
  fill(ctx, d.colors.silk, 0, 0, canvas.width, canvas.height)
  brocade(ctx, 0, 0, canvas.width, canvas.height)
  ctx.translate(0, band)
  drawTail(ctx, d, h)
  ctx.drawImage(picture, tail, 0)
  ctx.translate(tail + picture.width, 0)
  drawHead(ctx, d, h)
  return toBlob(canvas, 'image/jpeg') // 绢纹细碎，存 PNG 会有近三十兆
}
