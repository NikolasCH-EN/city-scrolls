import { classifyRings, VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import type { City } from '../data/cities'

// 坐标系：以城市中心为原点，单位米，x 向东，z 向南，y 向上
export type Point = [x: number, z: number]
export type Props = Record<string, string | number | boolean>

const EARTH = 40_075_016.686
/** 跨过 180 度经线时，瓦片编号接到地图另一头 */
const wrap = (x: number, z: number) => (x + 2 ** z) % 2 ** z
const mercatorX = (lng: number) => (lng + 180) / 360
const mercatorY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

export const FAR = 24_000 // 远山的范围（半边长，米）
export const NEAR = 5_200 // 建筑和细节的范围
const RELIEF = 1.35 // 山势夸张倍数；建筑高度不夸张

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

interface Tile {
  z: number
  x: number
  y: number
}

function paper(size: number, height = size) {
  const canvas = new OffscreenCanvas(size, height)
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!] as const
}

/** 下载一块瓦片。偶发失败重试两次；该处没有数据时返回 null */
async function download(url: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      if (res.status === 404 || res.status === 204) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.blob()
    } catch (e) {
      if (attempt === 2) throw e
      await new Promise((resolve) => setTimeout(resolve, 600 * 3 ** attempt))
    }
  }
}

/** 在画布上双线性取样，返回红色通道 0~255 */
function sampler(data: Uint8ClampedArray, size: number) {
  return (x: number, z: number) => {
    const u = clamp(((x + NEAR) / (NEAR * 2)) * size - 0.5, 0, size - 1.001)
    const v = clamp(((z + NEAR) / (NEAR * 2)) * size - 0.5, 0, size - 1.001)
    const i = (Math.floor(v) * size + Math.floor(u)) * 4
    const [fu, fv] = [u % 1, v % 1]
    const top = data[i] * (1 - fu) + data[i + 4] * fu
    const bottom = data[i + size * 4] * (1 - fu) + data[i + size * 4 + 4] * fu
    return top * (1 - fv) + bottom * fv
  }
}
const inNear = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < NEAR

/** 开运算：先取附近最低，再取附近最高，再抹平。比半径窄的凸起（楼群）会消失，成片的山坡不变 */
function open(grid: Float32Array, width: number, radius: number) {
  const height = grid.length / width
  // 分段记下从段首、段尾起的最低值，任意一段窗口就只要比较两个数，与半径无关。sign 为 -1 时取最高
  const sweep = (from: Float32Array, sign: 1 | -1) => {
    const window = radius * 2 + 1
    for (const [stride, count, step, lines] of [[1, width, width, height], [width, height, 1, width]]) {
      const next = new Float32Array(from.length)
      const size = Math.ceil((count + radius * 2) / window) * window
      const [row, head, tail] = [new Float32Array(size), new Float32Array(size), new Float32Array(size)]
      for (let line = 0; line < lines; line++) {
        row.fill(Infinity)
        for (let i = 0; i < count; i++) row[i + radius] = from[line * step + i * stride] * sign
        for (let i = 0; i < size; i++) head[i] = i % window === 0 || row[i] < head[i - 1] ? row[i] : head[i - 1]
        for (let i = size - 1; i >= 0; i--) tail[i] = i % window === window - 1 || row[i] < tail[i + 1] ? row[i] : tail[i + 1]
        for (let i = 0; i < count; i++) next[line * step + i * stride] = (tail[i] < head[i + window - 1] ? tail[i] : head[i + window - 1]) * sign
      }
      from = next
    }
    return from
  }
  const mean = (from: Float32Array) => {
    const half = Math.max(1, radius >> 1)
    for (const [stride, count, step, lines] of [[1, width, width, height], [width, height, 1, width]]) {
      const next = new Float32Array(from.length)
      for (let line = 0; line < lines; line++) {
        let [sum, n] = [0, 0]
        for (let i = -half; i < count; i++) {
          if (i + half < count) [sum, n] = [sum + from[line * step + (i + half) * stride], n + 1]
          if (i - half - 1 >= 0) [sum, n] = [sum - from[line * step + (i - half - 1) * stride], n - 1]
          if (i >= 0) next[line * step + i * stride] = sum / n
        }
      }
      from = next
    }
    return from
  }
  return mean(sweep(sweep(grid, 1), -1))
}

export async function loadCity([lng, lat]: City['center'], maskSize: number) {
  const [x0, y0] = [mercatorX(lng), mercatorY(lat)]
  const scale = EARTH * Math.cos((lat * Math.PI) / 180)
  const project = (lng: number, lat: number): Point => [(mercatorX(lng) - x0) * scale, (mercatorY(lat) - y0) * scale]

  const tilesWithin = (half: number, z: number): Tile[] => {
    const n = 2 ** z
    const range = (c: number) => {
      const lo = Math.floor((c - half / scale) * n)
      return Array.from({ length: Math.floor((c + half / scale) * n) - lo + 1 }, (_, i) => lo + i)
    }
    return range(x0).flatMap((x) => range(y0).map((y) => ({ z, x, y })))
  }

  /** 高程，拼成一张网格后双线性取样 */
  async function loadDem(half: number, z: number, blur: number, clean = false) {
    const tiles = tilesWithin(half, z)
    const minX = Math.min(...tiles.map((t) => t.x))
    const minY = Math.min(...tiles.map((t) => t.y))
    const width = (Math.max(...tiles.map((t) => t.x)) - minX + 1) * 256
    const height = (Math.max(...tiles.map((t) => t.y)) - minY + 1) * 256
    const [, ctx] = paper(width, height)
    ctx.fillStyle = '#800000' // 缺瓦片的地方按海拔 0 米
    ctx.fillRect(0, 0, width, height)
    await Promise.all(
      tiles.map(async (t) => {
        const blob = await download(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${wrap(t.x, z)}/${t.y}.png`)
        if (!blob) return
        const image = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
        ctx.drawImage(image, (t.x - minX) * 256, (t.y - minY) * 256)
      }),
    )
    const { data } = ctx.getImageData(0, 0, width, height)
    // 海里是水深，截到略低于海平面
    let grid = Float32Array.from({ length: data.length / 4 }, (_, i) =>
      Math.max(-6, data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768),
    )
    // 个别格子是坏点，会比四周突然高出上百米：换成附近的中位数
    const spikes: [number, number][] = []
    for (let y = 3; y < height - 3; y++)
      for (let x = 3, i = y * width + 3; x < width - 3; x++, i++) {
        if (grid[i] - (grid[i - 3] + grid[i + 3] + grid[i - width * 3] + grid[i + width * 3]) / 4 < 100) continue
        const around: number[] = []
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) around.push(grid[i + dy * width + dx])
        const median = around.sort((a, b) => a - b)[24]
        if (grid[i] - median > 90) spikes.push([i, median])
      }
    for (const [i, median] of spikes) grid[i] = median
    // 高程数据把楼群也算成了地面，抹平一些
    for (let pass = 0; pass < blur; pass++) {
      const next = grid.slice()
      for (let i = width + 1; i < grid.length - width - 1; i++)
        next[i] = (grid[i] * 2 + grid[i - 1] + grid[i + 1] + grid[i - width] + grid[i + width]) / 6
      grid = next
    }
    const unit = (2 ** z * 256) / scale
    const bare = clean ? open(grid, width, Math.round(170 * unit)) : grid
    const originX = x0 * 2 ** z * 256 - minX * 256 - 0.5
    const originY = y0 * 2 ** z * 256 - minY * 256 - 0.5
    /** bareness 为 1 时取去掉楼群以后的地面 */
    return (x: number, z: number, bareness = 0) => {
      const px = clamp(x * unit + originX, 0, width - 1.001)
      const py = clamp(z * unit + originY, 0, height - 1.001)
      const i = Math.floor(py) * width + Math.floor(px)
      const [fx, fy] = [px % 1, py % 1]
      const read = (g: Float32Array) =>
        (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + width] * (1 - fx) + g[i + width + 1] * fx) * fy
      return bareness === 0 ? read(grid) : read(grid) * (1 - bareness) + read(bare) * bareness
    }
  }

  const index = await download('https://tiles.openfreemap.org/planet')
  if (!index) throw new Error('地图目录不存在')
  const template: string = JSON.parse(await index.text()).tiles[0]

  async function loadVector(half: number, z: number) {
    return Promise.all(
      tilesWithin(half, z).map(async (t) => {
        const blob = await download(template.replace('{z}', `${z}`).replace('{x}', `${wrap(t.x, z)}`).replace('{y}', `${t.y}`))
        const layers = blob?.size ? new VectorTile(new PbfReader(new Uint8Array(await blob.arrayBuffer()))).layers : {}
        /** 每个多边形或线条调用一次；inside 表示中心落在本瓦片内，用来去掉相邻瓦片重复的部分 */
        return (layer: string, visit: (rings: Point[][], props: Props, inside: boolean) => void) => {
          const l = layers[layer]
          for (let i = 0; i < (l?.length ?? 0); i++) {
            const f = l.feature(i)
            const shapes = f.type === 3 ? classifyRings(f.loadGeometry()) : f.loadGeometry().map((line) => [line])
            for (const shape of shapes) {
              const [ring] = shape
              const cx = ring.reduce((s, p) => s + p.x, 0) / ring.length
              const cy = ring.reduce((s, p) => s + p.y, 0) / ring.length
              const rings = shape.map((r) =>
                r.map((p): Point => [
                  ((t.x + p.x / l.extent) / 2 ** z - x0) * scale,
                  ((t.y + p.y / l.extent) / 2 ** z - y0) * scale,
                ]),
              )
              visit(rings, f.properties as Props, cx >= 0 && cy >= 0 && cx < l.extent && cy < l.extent)
            }
          }
        }
      }),
    )
  }
  type Visit = Awaited<ReturnType<typeof loadVector>>

  const trace = (ctx: OffscreenCanvasRenderingContext2D, rings: Point[][], half: number, k: number) => {
    ctx.beginPath()
    for (const ring of rings) ring.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo']((x + half) * k, (z + half) * k))
  }

  /** 把水面、林地、道路画成一张遮罩：红、绿、蓝各存一种 */
  function drawMask(tiles: Visit, half: number, roads: [test: RegExp, width: number][]) {
    const [canvas, ctx] = paper(maskSize)
    const k = maskSize / (half * 2)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, maskSize, maskSize)
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const visit of tiles) {
      visit('water', (rings) => {
        trace(ctx, rings, half, k)
        ctx.fillStyle = '#f00'
        ctx.fill('evenodd')
      })
      visit('landcover', (rings, p) => {
        if (!/wood|grass|wetland/.test(String(p.class))) return
        trace(ctx, rings, half, k)
        ctx.fillStyle = p.class === 'wood' ? '#0f0' : '#070'
        ctx.fill('evenodd')
      })
      visit('transportation', (rings, p) => {
        const road = roads.find(([test]) => test.test(String(p.class)))
        if (!road || p.brunnel === 'tunnel' || p.brunnel === 'bridge') return
        trace(ctx, rings, half, k)
        ctx.strokeStyle = '#00f'
        ctx.lineWidth = Math.max(1, road[1] * k)
        ctx.stroke()
      })
    }
    return canvas
  }

  const [farDem, nearDem, farTiles, nearTiles] = await Promise.all([
    loadDem(FAR, 11, 1),
    loadDem(NEAR + 1500, 13, 5, true),
    loadVector(FAR, 11),
    loadVector(NEAR, 14),
  ])

  const farMask = drawMask(farTiles, FAR, [[/motorway|trunk|primary/, 14]])
  const nearMask = drawMask(nearTiles, NEAR, [
    [/motorway|trunk/, 18],
    [/primary|secondary/, 13],
    [/tertiary|minor|service/, 6],
  ])

  const shrink = (size: number) => {
    const [, ctx] = paper(size)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(nearMask, 0, 0, size, size)
    return ctx.getImageData(0, 0, size, size).data
  }

  // 处理器端只需要查“是不是水、是不是树林”，用小图即可
  const PROBE = 1300
  const probe = shrink(PROBE)
  const cover = (x: number, z: number) => {
    if (!inNear(x, z)) return { water: 0, wood: 0 }
    const i = (Math.floor(((z + NEAR) / (NEAR * 2)) * PROBE) * PROBE + Math.floor(((x + NEAR) / (NEAR * 2)) * PROBE)) * 4
    return { water: probe[i] / 255, wood: probe[i + 1] / 255 }
  }
  // 岸坡：把水面缩成很小的图再插值，得到一条约百米宽的缓坡，江岸才不会被地面网格切成锯齿
  const bank = sampler(shrink(200), 200)
  // 更小的图反映水面有多开阔，用来决定桥有多高
  const breadth = sampler(shrink(40), 40)
  const openness = (x: number, z: number) => breadth(x, z) / 255

  // 哪里楼多：把楼的轮廓画在小图上，再缩小晕开
  const [plan, planCtx] = paper(400)
  planCtx.fillStyle = '#f00'
  for (const visit of nearTiles)
    visit('building', (rings) => {
      trace(planCtx, rings, NEAR, 400 / (NEAR * 2))
      planCtx.fill()
    })
  const [, blocks] = paper(50)
  blocks.imageSmoothingQuality = 'high'
  blocks.drawImage(plan, 0, 0, 50, 50)
  const density = sampler(blocks.getImageData(0, 0, 50, 50).data, 50)
  const built = (x: number, z: number) => (inNear(x, z) ? smooth(0.05, 0.18, density(x, z) / 255) : 0)

  const raw = (x: number, z: number) => {
    const t = smooth(NEAR + 1200, NEAR - 200, Math.max(Math.abs(x), Math.abs(z)))
    if (t === 0) return farDem(x, z)
    const near = nearDem(x, z, built(x, z))
    return t === 1 ? near : farDem(x, z) * (1 - t) + near * t
  }
  // 主水面的高度：取中心附近所有水面的中位数，作为全图的零点。没有水面，或水面只是山上的水库时，改用低处的地面
  const levels: number[] = []
  const heights: number[] = []
  for (let x = -NEAR; x < NEAR; x += 60)
    for (let z = -NEAR; z < NEAR; z += 60) {
      const height = raw(x, z)
      heights.push(height)
      if (cover(x, z).water > 0.9) levels.push(height)
    }
  // 中心一带有多少水面，环境声用
  let wet = 0
  for (let x = -2000; x <= 2000; x += 100) for (let z = -2000; z <= 2000; z += 100) wet += cover(x, z).water / 41 ** 2
  const at = (list: number[], share: number) => list.sort((a, b) => a - b)[Math.floor(list.length * share)]
  const low = at(heights, 0.05)
  const water = at(levels, 0.5) ?? Infinity
  const river = Math.max(0, water > low + 25 ? low : water)

  // 每片水面各自压平。高程数据里桥和岸边的楼都会混进水面，所以取岸线高度中偏低的值；比主水面高不了多少的都算主水面
  const POOL = 400
  const [, pool] = paper(POOL)
  const pools: { rings: Point[][]; level: number }[] = []
  for (const visit of nearTiles)
    visit('water', (rings) => {
      const shore = rings[0].filter(([x, z]) => inNear(x, z)).map(([x, z]) => raw(x, z)).sort((a, b) => a - b)
      const level = (shore[shore.length >> 2] ?? river) - river
      if (level > 14) pools.push({ rings, level })
    })
  pool.lineJoin = 'round'
  pool.lineWidth = (160 / (NEAR * 2)) * POOL
  for (const { rings, level } of pools) {
    trace(pool, rings, NEAR, POOL / (NEAR * 2))
    pool.fillStyle = pool.strokeStyle = `rgb(${Math.min(255, Math.round(level / 2))} 0 0)`
    pool.fill('evenodd')
    pool.stroke()
  }
  const poolLevel = sampler(pool.getImageData(0, 0, POOL, POOL).data, POOL)

  const ground = (x: number, z: number) => {
    // 比零点略低的多半是误差，按平地画；低很多的是真的山谷
    const above = raw(x, z) - river
    const land = above > 2 ? above : Math.min(2, above + 14)
    const water = inNear(x, z) ? smooth(0.1, 0.6, bank(x, z) / 255) : 0
    return (land * (1 - water) + poolLevel(x, z) * 2 * water) * RELIEF
  }

  return { project, ground, cover, openness, wet, farMask, nearMask, nearTiles }
}

/** 画不下的矮房子，只在地面图上染出屋顶的形状。存在红色通道的低段（水面是满值），不影响水和路 */
export function paintRoofs(mask: OffscreenCanvas, roofs: Point[][]) {
  const ctx = mask.getContext('2d')!
  const k = mask.width / (NEAR * 2)
  ctx.globalCompositeOperation = 'lighten'
  ctx.fillStyle = '#4d0000'
  for (let i = 0; i < roofs.length; i += 500) {
    ctx.beginPath()
    for (const ring of roofs.slice(i, i + 500)) ring.forEach(([x, z], j) => ctx[j ? 'lineTo' : 'moveTo']((x + NEAR) * k, (z + NEAR) * k))
    ctx.fill()
  }
}

export type CityData = Awaited<ReturnType<typeof loadCity>>
export type Ground = (x: number, z: number) => number
