import { hash } from './buildings'
import { FAR, NEAR, type CityData, type Ground } from './data'

/** 网格的第 i 条线在哪里：中心密、四周疏 */
const warp = (i: number, n: number) => {
  const u = (i / n) * 2 - 1
  return FAR * (0.2 * u + 0.8 * u ** 3)
}

export function buildTerrain({ ground }: CityData, n: number) {
  const row = n + 1
  const height = new Float32Array(row * row)
  for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) height[k] = ground(warp(i, n), warp(j, n))
  return height
}

/** 由高度网格还原出顶点、法线和三角形 */
export function terrainMesh(height: Float32Array) {
  const row = Math.sqrt(height.length)
  const n = row - 1
  const position = new Float32Array(height.length * 3)
  const normal = new Int8Array(height.length * 4)
  const index = new Uint32Array(n * n * 6)
  const lines = Array.from({ length: row }, (_, i) => warp(i, n))
  let t = 0
  for (let j = 0, k = 0; j <= n; j++)
    for (let i = 0; i <= n; i++, k++) {
      position.set([lines[i], height[k], lines[j]], k * 3)
      const [w, e] = [Math.max(0, i - 1), Math.min(n, i + 1)]
      const [u, d] = [Math.max(0, j - 1), Math.min(n, j + 1)]
      const dx = (height[j * row + e] - height[j * row + w]) / (lines[e] - lines[w])
      const dz = (height[d * row + i] - height[u * row + i]) / (lines[d] - lines[u])
      const length = Math.hypot(dx, 1, dz)
      normal.set([(-dx / length) * 127, 127 / length, (-dz / length) * 127], k * 4)
      if (i < n && j < n) {
        index.set([k, k + row, k + 1, k + 1, k + row, k + row + 1], t)
        t += 6
      }
    }
  return { position, normal, index }
}

/** 按网格插值取高度，保证房子和树正好落在画出来的地面上 */
export function heightAt(height: Float32Array): Ground {
  const row = Math.sqrt(height.length)
  const n = row - 1
  const locate = (v: number) => {
    let [lo, hi] = [0, n]
    while (hi - lo > 1) {
      const middle = (lo + hi) >> 1
      if (warp(middle, n) <= v) lo = middle
      else hi = middle
    }
    return [lo, Math.min(1, Math.max(0, (v - warp(lo, n)) / (warp(hi, n) - warp(lo, n))))]
  }
  return (x, z) => {
    const [i, fx] = locate(x)
    const [j, fz] = locate(z)
    const k = j * row + i
    return (height[k] * (1 - fx) + height[k + 1] * fx) * (1 - fz) + (height[k + row] * (1 - fx) + height[k + row + 1] * fx) * fz
  }
}

/** 树的位置和大小，四个一组：x、y、z、尺寸 */
export function plantTrees({ cover }: CityData, ground: Ground, limit: number) {
  const trees: number[] = []
  for (let i = 0; i < limit * 5 && trees.length < limit * 4; i++) {
    const [x, z] = [(hash(i, 5) - 0.5) * 2 * NEAR, (hash(i, 6) - 0.5) * 2 * NEAR]
    const { water, wood } = cover(x, z)
    if (water > 0.05 || hash(i, 7) > Math.max(wood, 0.07)) continue
    trees.push(x, ground(x, z), z, 13 + hash(i, 8) * 15)
  }
  return new Float32Array(trees)
}
