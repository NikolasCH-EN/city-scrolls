import * as THREE from 'three'
import * as shaders from './craneShaders'
import { PART } from './craneShaders'
import { direction, type Flight } from './flight'
import type { Ground } from './data'

type Vec3 = [x: number, y: number, z: number]

/** 收集顶点。头朝 x 正方向，翼展约 18 米，比真的鹤大好几倍，远看才有气势 */
class Sketch {
  private readonly position: number[] = []
  private readonly normal: number[] = []
  private readonly part: number[] = []
  private readonly index: number[] = []

  private grid(rows: number, columns: number) {
    const from = this.position.length / 3 - rows * columns
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < columns - 1; j++) {
        const a = from + i * columns + j
        this.index.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns)
      }
  }

  /** 一段圆管，沿着 path 走，每处的粗细不同；wide 是横向比纵向宽多少 */
  tube(path: [...Vec3, radius: number][], part: number, wide = 1, sides = 10) {
    path.forEach(([x, y, z, r], i) => {
      const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]]
      const along = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      const across = Math.abs(along.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0).cross(along).normalize()
      const up = new THREE.Vector3().crossVectors(along, across)
      for (let j = 0; j <= sides; j++) {
        const turn = (j / sides) * Math.PI * 2
        const out = across.clone().multiplyScalar(Math.cos(turn) * wide).addScaledVector(up, Math.sin(turn))
        this.position.push(x + out.x * r, y + out.y * r, z + out.z * r)
        const slope = (b[3] - a[3]) / Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
        out.normalize().addScaledVector(along, -slope).normalize()
        this.normal.push(out.x, out.y, out.z)
        this.part.push(part, i / (path.length - 1), 0.5, 0)
      }
    })
    this.grid(path.length, sides + 1)
  }

  /** 一根羽毛，从 base 起朝 angle（0 是正后方，90 是朝外）伸出去；side 为 ±1 时跟着翅膀动 */
  feather(base: Vec3, angle: number, length: number, width: number, part: number, number: number, side: number, curl = 0) {
    const [c, s] = [Math.cos(THREE.MathUtils.degToRad(angle)), Math.sin(THREE.MathUtils.degToRad(angle))]
    const way = side || 1
    const shape = [[0, 0.7], [0.3, 1], [0.65, 1], [0.86, 0.78], [0.96, 0.42], [1, 0.1]]
    for (const [t, w] of shape)
      for (const k of [-1, 0, 1]) {
        const [back, out] = [t * length * c - (k * w * width * s) / 2, t * length * s + (k * w * width * c) / 2]
        this.position.push(base[0] - back, base[1] + curl * t * t - Math.abs(k) * 0.03, base[2] + out * way)
        this.normal.push(0, 1, 0)
        this.part.push(part, t, number + 0.5 + k * 0.49, Math.abs(side) === 1 ? side : 0)
      }
    this.grid(shape.length, 3)
  }

  /** 翅膀前半截的一整片覆羽 */
  coverts(side: number) {
    const [spans, chords] = [12, 5]
    for (let i = 0; i <= spans; i++)
      for (let j = 0; j <= chords; j++) {
        const [u, v] = [i / spans, j / chords]
        const front = 1.5 + 0.9 * Math.sin(Math.min(1, u * 1.25) * 1.45)
        const deep = THREE.MathUtils.lerp(2.1, 1.1, u ** 1.5)
        this.position.push(front - v * deep, 0.42 + Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.2)) * 0.2, side * (0.5 + u * 5.6))
        this.normal.push(THREE.MathUtils.lerp(0.55, -0.2, v), 1, 0)
        this.part.push(PART.covert, v, 0.5, side)
      }
    this.grid(spans + 1, chords + 1)
  }

  finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 4))
    geometry.setIndex(this.index)
    return geometry
  }
}

function craneGeometry(ridden: boolean) {
  const sketch = new Sketch()
  const feather = sketch.feather.bind(sketch)
  sketch.tube([[-3, 0.1, 0, 0.12], [-2.3, 0.05, 0, 0.5], [-1.2, 0, 0, 0.86], [0.2, 0, 0, 0.98], [1.3, 0.05, 0, 0.84], [2.1, 0.12, 0, 0.55], [2.75, 0.2, 0, 0.34]], PART.down, 1.08, 14)
  sketch.tube([[2.6, 0.18, 0, 0.36], [3.3, 0.26, 0, 0.25], [4.3, 0.36, 0, 0.19], [5.3, 0.52, 0, 0.18], [5.8, 0.62, 0, 0.23], [6.15, 0.68, 0, 0.29], [6.45, 0.67, 0, 0.23], [6.65, 0.64, 0, 0.13]], PART.neck)
  sketch.tube([[6.6, 0.64, 0, 0.12], [7.2, 0.58, 0, 0.07], [7.85, 0.52, 0, 0.015]], PART.beak, 1, 6)
  for (const s of [-1, 1]) {
    sketch.tube([[-1.3, -0.55, s * 0.35, 0.2], [-2.6, -0.5, s * 0.28, 0.085], [-4, -0.42, s * 0.24, 0.11], [-5.6, -0.42, s * 0.22, 0.06], [-6.5, -0.5, s * 0.24, 0.02]], PART.leg, 1, 6)
    for (let i = 0; i < 3; i++) feather([-2.2, 0.2 - i * 0.03, s * (0.08 + i * 0.16)], 4 + i * 9, 1.9 - i * 0.15, 0.5, PART.pinion, 30 + i, 0)
    // 从里往外：内侧的飞羽黑，朝后；外侧的白，像手指一样张开。两种都压在覆羽下面
    for (let i = 0; i < 10; i++) {
      const u = i / 9
      feather([0.1 + 0.95 * Math.sin(u * 1.5), 0.36 - i * 0.012, s * (0.55 + u * 4.3)], u * 16, 2.5 - 0.35 * u + (i < 3 ? 0.55 - i * 0.15 : 0), 0.66, PART.quill, i, s)
    }
    for (let i = 0; i < 8; i++) {
      const u = i / 7
      feather([1.15 + 0.85 * u, 0.3 + i * 0.016, s * (5.05 + u * 0.95)], 22 + u * 62, 2.7 + 1.05 * Math.sin(u * 2.4), 0.6, PART.pinion, 12 + i, s, 0.35)
    }
    sketch.coverts(s)
  }
  if (!ridden) return sketch.finish()

  // 骑鹤的人：斗笠、朱衣，手里挑一盏灯
  const x = 0.7
  sketch.tube([[x - 0.1, 0.75, 0, 1.02], [x, 1.05, 0, 0.98], [x, 1.5, 0, 0.7], [x, 2.1, 0, 0.55], [x, 2.5, 0, 0.5], [x, 2.72, 0, 0.3], [x, 2.85, 0, 0.14]], PART.robe, 1.12, 14)
  for (const s of [-1, 1]) sketch.tube([[x, 2.5, s * 0.42, 0.2], [x + 0.35, 2.05, s * 0.66, 0.24], [x + 0.9, 1.85, s * 0.5, 0.3], [x + 1.05, 1.85, s * 0.46, 0.04]], PART.robe, 1, 8)
  sketch.tube([[x, 2.8, 0, 0.13], [x + 0.03, 2.95, 0, 0.27], [x + 0.03, 3.15, 0, 0.3], [x, 3.35, 0, 0.16]], PART.skin, 1, 10)
  sketch.tube([[x, 3.12, 0, 1.02], [x, 3.2, 0, 0.9], [x, 3.45, 0, 0.45], [x, 3.72, 0, 0.03]], PART.hat, 1, 18)
  sketch.tube([[x + 0.8, 1.7, 0.5, 0.04], [x + 1.6, 2.9, 1.2, 0.035], [x + 2.2, 3.45, 1.7, 0.03]], PART.pole, 1, 5)
  sketch.tube([[x + 2.2, 3.4, 1.7, 0.015], [x + 2.2, 3, 1.7, 0.015]], PART.pole, 1, 4)
  sketch.tube([[x + 2.2, 3.02, 1.7, 0.12], [x + 2.2, 2.9, 1.7, 0.3], [x + 2.2, 2.6, 1.7, 0.36], [x + 2.2, 2.3, 1.7, 0.3], [x + 2.2, 2.18, 1.7, 0.12]], PART.lamp, 1, 10)
  return sketch.finish()
}

interface Crane {
  mesh: THREE.Mesh
  wing: THREE.Vector2 // 扇到哪里、多用力
}

// 同飞的两只：在身前多远、右边多远、高多少
const COMPANIONS: Vec3[] = [[48, 46, 9], [92, -58, 20]]

/** 仙鹤、同伴和身边的云；怎么飞由 flight.ts 决定 */
export class Cranes {
  private readonly flock: Crane[]
  private readonly group = new THREE.Group()
  private readonly puffs: THREE.Mesh
  private heading: number | null = null // 同伴跟得慢半拍

  constructor(private readonly uniforms: Record<string, THREE.IUniform>, scene: THREE.Scene, overlay: THREE.Scene, modest: boolean) {
    const [ridden, free] = [craneGeometry(true), craneGeometry(false)]
    this.flock = [ridden, free, free].map((geometry, i) => {
      const wing = new THREE.Vector2(i * 1.9, 0)
      const material = new THREE.ShaderMaterial({
        vertexShader: shaders.craneVertex, fragmentShader: shaders.craneFragment,
        uniforms: { ...uniforms, uWing: { value: wing } }, glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = mesh.matrixAutoUpdate = false
      this.group.add(mesh)
      return { mesh, wing }
    })
    const card = new THREE.PlaneGeometry(2, 2)
    const cards = new THREE.InstancedBufferGeometry()
    cards.index = card.index
    cards.setAttribute('position', card.getAttribute('position'))
    cards.instanceCount = modest ? 22 : 40
    this.puffs = new THREE.Mesh(
      cards,
      new THREE.ShaderMaterial({
        vertexShader: shaders.puffVertex, fragmentShader: shaders.puffFragment, uniforms, glslVersion: THREE.GLSL3,
        depthTest: false, depthWrite: false, transparent: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    )
    this.puffs.frustumCulled = false
    this.group.visible = this.puffs.visible = false
    scene.add(this.group)
    overlay.add(this.puffs)
  }

  set visible(on: boolean) {
    this.group.visible = this.puffs.visible = on
    this.uniforms.uPuffs.value = on ? 1 : 0
    this.heading = null
  }

  /** 每帧摆好姿势 */
  pose(flight: Flight, clearance: Ground, seconds: number) {
    const { heading, pitch, bank, position, phase, beat } = flight
    const first = this.heading === null
    this.heading ??= heading
    this.heading += (heading - this.heading) * (1 - Math.exp(-seconds * 1.1))
    const [lead, ...others] = this.flock
    this.place(lead, position, heading, pitch * 0.85, bank, phase, beat)
    others.forEach((crane, i) => {
      const [ahead, right, up] = COMPANIONS[i]
      const t = flight.time + i * 7
      const spot = position
        .clone()
        .addScaledVector(direction(this.heading!, 0), ahead + Math.sin(t * 0.31) * 14)
        .addScaledVector(direction(this.heading! + 90, 0), right + Math.sin(t * 0.23) * 12)
      spot.y += up + Math.sin(t * 0.41) * 5
      const old = new THREE.Vector3().setFromMatrixPosition(crane.mesh.matrix)
      const floor = clearance(spot.x, spot.z) + 12
      spot.y = Math.max(spot.y, first ? floor : Math.max(floor, old.y + Math.min(0, spot.y - old.y) * (1 - Math.exp(-seconds * 1.5))))
      if (!first) spot.y = old.y + (spot.y - old.y) * (1 - Math.exp(-seconds * 5))
      this.place(crane, spot, this.heading! + Math.cos(t * 0.23) * 3, pitch * 0.7, bank * 0.8, phase * 1.07 + i * 2.1, Math.min(1, beat * 0.7 + 0.2))
    })
  }

  private place({ mesh, wing }: Crane, at: THREE.Vector3, heading: number, pitch: number, bank: number, phase: number, beat: number) {
    wing.set(phase, beat)
    const ahead = direction(heading, pitch)
    const right = direction(heading + 90, 0).applyAxisAngle(ahead, THREE.MathUtils.degToRad(bank))
    const up = new THREE.Vector3().crossVectors(right, ahead)
    mesh.matrix.makeBasis(ahead, up, right).setPosition(at.x, at.y - Math.sin(phase) * beat * 0.5, at.z) // 翅膀往下压时身子往上抬
    mesh.matrixWorldNeedsUpdate = true
  }
}
