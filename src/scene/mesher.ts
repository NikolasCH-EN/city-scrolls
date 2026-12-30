import { ShapeUtils, Vector2, Vector3 } from 'three'
import type { Point } from './data'

export const LANDMARK = 0.97 // 种子大于 0.965 的建筑按地标上色，见着色器
export const KIND = { wall: 0, flat: 1, tile: 2, deck: 3, boat: 4, shell: 5 }

/** 平面上的矩形；long 沿 angle 方向 */
export interface Box {
  x: number
  z: number
  angle: number
  long: number
  short: number
}

export const rectangle = ({ x, z, angle, long, short }: Box): Point[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [
    x + (u * long * Math.cos(angle) - v * short * Math.sin(angle)) / 2,
    z + (u * long * Math.sin(angle) + v * short * Math.cos(angle)) / 2,
  ])

const UP = new Vector3(0, 1, 0)

/** 收集三角形。info 依次为：沿墙长度、离地高度、总高、类别 + 种子（种子在 0~1 之间） */
export class Mesher {
  count = 0
  /** 当前这栋楼看上去有多大（米），决定远处还勾不勾墨线 */
  size = 127
  private position = new Float32Array(3 << 18)
  private normal = new Int8Array(4 << 18)
  private info = new Float32Array(4 << 18)

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, along: number, up: number, height: number, tag: number) {
    const i = this.count++
    if (i * 4 >= this.normal.length) {
      const grow = <T extends Float32Array | Int8Array>(old: T): T => {
        const next = new (old.constructor as new (n: number) => T)(old.length * 2)
        next.set(old)
        return next
      }
      this.position = grow(this.position)
      this.normal = grow(this.normal)
      this.info = grow(this.info)
    }
    this.position[i * 3] = x
    this.position[i * 3 + 1] = y
    this.position[i * 3 + 2] = z
    this.normal[i * 4] = nx * 127
    this.normal[i * 4 + 1] = ny * 127
    this.normal[i * 4 + 2] = nz * 127
    this.normal[i * 4 + 3] = this.size
    this.info[i * 4] = along
    this.info[i * 4 + 1] = up
    this.info[i * 4 + 2] = height
    this.info[i * 4 + 3] = tag
  }

  /** 四边形；法线按给定的大致朝向取正 */
  quad(p: Vector3[], kind: number, height: number, seed: number, base: number, toward: Vector3) {
    const n = new Vector3().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0]))
    if (n.lengthSq() < 1e-8) n.crossVectors(p[2].clone().sub(p[0]), p[3].clone().sub(p[0]))
    n.normalize()
    if (n.dot(toward) < 0) n.negate()
    const width = p[0].distanceTo(p[1])
    for (const i of [0, 1, 2, 0, 2, 3])
      this.vertex(p[i].x, p[i].y, p[i].z, n.x, n.y, n.z, i === 0 || i === 3 ? 0 : width, p[i].y - base, height, kind + seed)
  }

  /** 直立的棱柱 */
  prism(rings: Point[][], bottom: number, top: number, base: number, seed: number, roof = true) {
    const height = top - base
    const [outer] = rings
    const side = Math.sign(ShapeUtils.area(outer.map(([x, z]) => new Vector2(x, z)))) || 1
    for (const ring of rings) {
      let along = 0
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i]
        const [bx, bz] = ring[(i + 1) % ring.length]
        const length = Math.hypot(bx - ax, bz - az)
        if (length < 0.1) continue
        const [nx, nz] = [((bz - az) / length) * side, (-(bx - ax) / length) * side]
        const put = (x: number, z: number, u: number, y: number) => this.vertex(x, y, z, nx, 0, nz, along + u, y - base, height, KIND.wall + seed)
        put(ax, az, 0, bottom)
        put(bx, bz, length, bottom)
        put(bx, bz, length, top)
        put(ax, az, 0, bottom)
        put(bx, bz, length, top)
        put(ax, az, 0, top)
        along += length
      }
    }
    if (!roof) return
    const flat = rings.map((r) => r.map(([x, z]) => new Vector2(x, z)))
    const all = flat.flat()
    for (const face of ShapeUtils.triangulateShape(flat[0], flat.slice(1)))
      for (const i of face) this.vertex(all[i].x, top, all[i].y, 0, 1, 0, 0, height, height, KIND.flat + seed)
  }

  /** 庑殿顶。近处的出檐、起翘，屋面上陡下缓；远处的只画四个斜面 */
  hipRoof({ x, z, angle, long, short }: Box, y: number, rise: number, overhang: number, seed: number, base: number, simple = false) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const at = (u: number, h: number, v: number) => new Vector3(x + u * cos - v * sin, y + h, z + u * sin + v * cos)
    const [l, s] = [long / 2 + overhang, short / 2 + overhang]
    const ridge = Math.max(0, l - s)
    // 从檐口到屋脊，每圈是一个矩形
    const eave = { u: l, v: s, h: 0, corner: simple ? 0 : overhang * 0.5 }
    const crest = { u: ridge, v: 0, h: rise, corner: 0 }
    const rings = simple
      ? [eave, crest]
      : [
          eave,
          { u: ridge + (l - ridge) * 0.62, v: s * 0.62, h: rise * 0.24, corner: 0 },
          { u: ridge + (l - ridge) * 0.28, v: s * 0.28, h: rise * 0.6, corner: 0 },
          crest,
        ]
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (let i = 0; i < rings.length - 1; i++) {
      const [a, b] = [rings[i], rings[i + 1]]
      corners.forEach(([su, sv], k) => {
        const [tu, tv] = corners[(k + 1) % 4]
        const quad = [at(su * a.u, a.h + a.corner, sv * a.v), at(tu * a.u, a.h + a.corner, tv * a.v), at(tu * b.u, b.h, tv * b.v), at(su * b.u, b.h, sv * b.v)]
        // 檐口中段比翼角低
        if (a.corner) {
          const mid = at(((su + tu) / 2) * a.u, 0, ((sv + tv) / 2) * a.v)
          const top = quad[2].clone().add(quad[3]).multiplyScalar(0.5)
          this.quad([quad[0], mid, top, quad[3]], KIND.tile, rise, seed, base, UP)
          this.quad([mid, quad[1], quad[2], top], KIND.tile, rise, seed, base, UP)
        } else this.quad(quad, KIND.tile, rise, seed, base, UP)
      })
    }
  }

  /** 从第 from 个顶点起，最高的一点 */
  highest(from: number): [x: number, y: number, z: number] | null {
    let best = -1
    for (let i = from; i < this.count; i++) if (best < 0 || this.position[i * 3 + 1] > this.position[best * 3 + 1]) best = i
    return best < 0 ? null : [this.position[best * 3], this.position[best * 3 + 1], this.position[best * 3 + 2]]
  }

  finish() {
    return {
      position: this.position.slice(0, this.count * 3),
      normal: this.normal.slice(0, this.count * 4),
      info: this.info.slice(0, this.count * 4),
    }
  }
}
