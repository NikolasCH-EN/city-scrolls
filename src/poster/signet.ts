import { FONT } from './templates'

/** 私章。zhu 是朱文：红字红框，透着底；bai 是白文：红底白字 */
export interface Signet {
  text: string
  kind: 'zhu' | 'bai'
}

const han = /\p{Script=Han}/gu

/** 印面上刻什么。三个字的名字补一个“印”字，正好两行两列；外文按单词分行 */
export function legend(text: string): { han: boolean; lines: string[] } | null {
  const letters = text.match(han)
  if (letters) {
    const name = letters.slice(0, 4).join('')
    return { han: true, lines: name.length === 3 ? [name.slice(0, 2), `${name[2]}印`] : name.length === 4 ? [name.slice(0, 2), name.slice(2)] : [name] }
  }
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean).slice(0, 3)
  return words.length ? { han: false, lines: words.map((w) => w.slice(0, 12)) } : null
}

/** 名字太长、刻不全时，返回实际刻上去的字；刻得下就返回 null */
export function abridged(text: string): string | null {
  const content = legend(text)
  if (!content) return null
  const carved = content.han ? text.match(han)!.slice(0, 4).join('') : content.lines.join(' ')
  const whole = content.han ? text.replace(/[\s·•・]/g, '') : text.trim().toUpperCase().replace(/\s+/g, ' ')
  return carved === whole ? null : carved
}

/** 每次都一样的随机数，同一个名字刻出来的残破处相同 */
function dice(text: string) {
  let seed = [...text].reduce((s, c) => (s * 31 + c.codePointAt(0)!) % 2147483647, 7)
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

/** 刻一方章，高 size 像素。字撑满格子，边角有磕碰。ground 是朱文底下衬的颜色，盖在画上才看得清 */
export function carve({ text, kind }: Signet, size: number, [red, pale]: [string, string], ground?: string): HTMLCanvasElement | null {
  const content = legend(text)
  if (!content) return null
  const { lines } = content
  const random = dice(text + kind)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const inset = size * (kind === 'zhu' ? 0.13 : 0.1)
  const inner = size - inset * 2

  // 每个字占的格子：x、y、宽、高
  const cells: [text: string, x: number, y: number, w: number, h: number][] = []
  let width = size
  if (content.han) {
    const rows = lines[0].length
    width = lines.length === 1 && rows === 2 ? size * 0.6 : size
    const [w, h] = [(width - inset * 2) / lines.length, inner / rows]
    lines.forEach((line, i) => [...line].forEach((c, j) => cells.push([c, width - inset - (i + 1) * w, inset + j * h, w, h])))
  } else {
    const h = inner / Math.max(2, lines.length)
    ctx.font = `600 100px ${FONT}`
    width = Math.max(size * 0.8, Math.min(size * 2.2, (Math.max(...lines.map((l) => ctx.measureText(l).width)) / 100) * h * 1.02 + inset * 2))
    const top = (size - h * lines.length) / 2
    lines.forEach((line, i) => cells.push([line, inset, top + i * h, width - inset * 2, h]))
  }
  canvas.width = Math.ceil(width)
  canvas.height = Math.ceil(size)

  // 印边不是笔直的
  const outline = (gap: number, shake: number) => {
    const corners = [[gap, gap], [width - gap, gap], [width - gap, size - gap], [gap, size - gap]]
    ctx.beginPath()
    corners.forEach(([x, y], i) => {
      const [nx, ny] = corners[(i + 1) % 4]
      for (let t = 0; t < 1; t += 1 / 7) {
        const [px, py] = [x + (nx - x) * t + (random() - 0.5) * shake, y + (ny - y) * t + (random() - 0.5) * shake]
        if (i || t) ctx.lineTo(px, py)
        else ctx.moveTo(px, py)
      }
    })
    ctx.closePath()
  }
  ctx.lineJoin = 'round'
  ctx.fillStyle = ctx.strokeStyle = red
  outline(size * 0.035, size * 0.018)
  if (kind === 'bai') ctx.fill()
  else {
    if (ground) {
      ctx.globalAlpha = 0.72
      ctx.fillStyle = ground
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.lineWidth = size * 0.045
    ctx.stroke()
  }
  ctx.fillStyle = ctx.strokeStyle = kind === 'bai' ? pale : red
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const [c, x, y, w, h] of cells) {
    ctx.font = `600 100px ${FONT}`
    const m = ctx.measureText(c)
    const [gw, gh] = [m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent]
    if (!gw || !gh) continue
    const gap = size * (content.han ? 0.028 : 0.035)
    let [sx, sy] = [(w - gap * 2) / gw, (h - gap * 2) / gh]
    // 撑满格子，但“一”这样的扁字不能拉成方块
    const even = Math.min(sx, sy)
    ;[sx, sy] = [Math.min(sx, even * 1.45), Math.min(sy, even * 1.45)]
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.scale(sx, sy)
    const [ox, oy] = [(m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2]
    ctx.fillText(c, ox, oy)
    ctx.lineWidth = (kind === 'bai' ? 3.4 : 2.6) * (content.han ? 1 : 0.7)
    ctx.strokeText(c, ox, oy)
    ctx.restore()
  }

  // 磕碰和印泥没沾匀的地方
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = '#000'
  for (let i = 0; i < 46; i++) {
    const edge = i < 20
    const along = random()
    const side = Math.floor(random() * 4)
    const [x, y] = edge ? [side % 2 ? along * width : side ? width : 0, side % 2 ? (side > 1 ? size : 0) : along * size] : [random() * width, random() * size]
    const r = size * (edge ? 0.008 + random() ** 3 * 0.05 : 0.003 + random() ** 3 * 0.012)
    ctx.beginPath()
    ctx.ellipse(x, y, r * (0.7 + random()), r * (0.5 + random() * 0.7), random() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  return canvas
}
