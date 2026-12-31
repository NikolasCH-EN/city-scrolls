import * as THREE from 'three'
import { STOPS, type Life } from './life'
import * as shaders from './lifeShaders'
import { KIND, Mesher } from './mesher'

const SPARKS = 91 // 一朵烟花有多少粒，最后一粒是闪光，与着色器一致
const BIRDS = 13 // 一群有多少只

/** 船：两头翘的船身，大船挂两面硬帆，小船搭一个乌篷。船头朝 x 正方向，长约 40 米 */
function boatGeometry(big: boolean) {
  const mesher = new Mesher()
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  // 从船尾到船头：位置、船舷高度、半宽
  const ribs = [[-21, 8, 2.4], [-13, 4.6, 4.6], [9, 4.2, 4.6], [21, 7.4, 1]]
  ribs.slice(1).forEach(([x, y, w], i) => {
    const [px, py, pw] = ribs[i]
    mesher.quad([v(px, py - 1, -pw), v(x, y - 1, -w), v(x, y - 1, w), v(px, py - 1, pw)], KIND.boat, 0, 0, 0, v(0, 1, 0))
    for (const s of [-1, 1]) mesher.quad([v(px * 0.8, 0, pw * 0.55 * s), v(x * 0.8, 0, w * 0.55 * s), v(x, y, w * s), v(px, py, pw * s)], KIND.boat, 0, 0, 0, v(0, 0, s))
  })
  for (const [x, y, w] of [ribs[0], ribs[3]]) mesher.quad([v(x * 0.8, 0, -w * 0.55), v(x * 0.8, 0, w * 0.55), v(x, y, w), v(x, y, -w)], KIND.boat, 0, 0, 0, v(x, 0, 0))
  // 篷子
  const [from, to, tall] = big ? [-15, -6, 9.5] : [-9, 7, 10]
  const arch = [[-4.2, 4], [-2.8, tall - 1.2], [0, tall], [2.8, tall - 1.2], [4.2, 4]]
  arch.slice(1).forEach(([z, y], i) => {
    const [pz, py] = arch[i]
    mesher.quad([v(from, py, pz), v(to, py, pz), v(to, y, z), v(from, y, z)], KIND.boat, 0, 0.5, 0, v(0, 1, (z + pz) / 4))
  })
  // 帆略微斜着张开，迎面看过来也不会只剩一条线
  if (big)
    for (const [mast, foot, wide, high] of [[1, 9, 17, 42], [14, 9, 11, 30]]) {
      const [c, s] = [Math.cos(0.55), Math.sin(0.55)]
      const at = (u: number, y: number) => v(mast + u * wide * c, y, u * wide * s)
      const bands = 5
      for (let i = 0; i < bands; i++) {
        const [y0, y1] = [foot + ((high - foot) * i) / bands, foot + ((high - foot) * (i + 1)) / bands]
        const lean = (y: number) => (y - foot) / (high - foot)
        const edge = (y: number): [number, number] => [-0.32 + lean(y) * 0.14, 0.68 - lean(y) * 0.3]
        const [a, b] = [edge(y0), edge(y1)]
        mesher.quad([at(a[0], y0), at(a[1], y0), at(b[1], y1), at(b[0], y1)], KIND.boat, 30, 0, 0, v(-s, 0, c))
      }
      mesher.quad([v(mast - 0.35, 4, 0), v(mast + 0.35, 4, 0), v(mast + 0.35, high + 3, 0), v(mast - 0.35, high + 3, 0)], KIND.boat, 2, 0.5, 0, v(0, 0, 1))
    }
  const { position, normal, info } = mesher.finish()
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('face', new THREE.BufferAttribute(normal, 4, true))
  geometry.setAttribute('info', new THREE.BufferAttribute(info, 4))
  return geometry
}

/** 很多张一样的小方片，每张画什么由着色器决定 */
function cards(count: number) {
  const card = new THREE.PlaneGeometry(2, 2)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = card.index
  geometry.setAttribute('position', card.getAttribute('position'))
  geometry.instanceCount = count
  return geometry
}

interface Fleet {
  mesh: THREE.Mesh
  pose: THREE.InstancedBufferAttribute
  trim: THREE.InstancedBufferAttribute
  boats: number[]
}

/** 画里会动的东西。船和楼一起画，会被勾上墨线；其余的叠在画好的画面上 */
export class Living {
  /** 叠在成画上面的一层 */
  readonly overlay = new THREE.Scene()
  private readonly own = new THREE.Group() // 跟着城市换的
  private readonly fleets = new THREE.Group()
  private readonly materials: Record<'boat' | 'traffic' | 'smoke' | 'bird' | 'firework' | 'lantern', THREE.ShaderMaterial>
  private readonly fireworks: THREE.Mesh
  private readonly lanterns: THREE.Mesh
  private life: Life | null = null
  private fleet: Fleet[] = []

  constructor(private readonly uniforms: Record<string, THREE.IUniform>, scene: THREE.Scene, private readonly modest: boolean) {
    const paint = (vertexShader: string, fragmentShader: string) =>
      new THREE.ShaderMaterial({
        vertexShader, fragmentShader, uniforms, glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
        depthTest: false, depthWrite: false, transparent: true,
        // 颜色先乘好透明度：烟是盖上去的，灯火是亮上去的，用同一种混合
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      })
    this.materials = {
      boat: new THREE.ShaderMaterial({ vertexShader: shaders.boatVertex, fragmentShader: shaders.boatFragment, uniforms, glslVersion: THREE.GLSL3, side: THREE.DoubleSide }),
      traffic: paint(shaders.trafficVertex, shaders.trafficFragment),
      smoke: paint(shaders.smokeVertex, shaders.smokeFragment),
      bird: paint(shaders.birdVertex, shaders.birdFragment),
      firework: paint(shaders.fireworkVertex, shaders.fireworkFragment),
      lantern: paint(shaders.lanternVertex, shaders.lanternFragment),
    }
    this.fireworks = new THREE.Mesh(cards(0), this.materials.firework)
    this.lanterns = new THREE.Mesh(cards(0), this.materials.lantern)
    this.fireworks.frustumCulled = this.lanterns.frustumCulled = false
    this.overlay.add(this.own, this.lanterns, this.fireworks)
    scene.add(this.fleets)
  }

  install(life: Life) {
    this.clear()
    this.life = life
    const { traffic, smoke, flocks, boats } = life
    const lights = new THREE.BufferGeometry()
    lights.setAttribute('position', new THREE.BufferAttribute(traffic.position, 3))
    lights.setAttribute('road', new THREE.BufferAttribute(traffic.road, 4))
    lights.setIndex(new THREE.BufferAttribute(traffic.index, 1))
    const wisps = cards(smoke.length / 4)
    wisps.setAttribute('hearth', new THREE.InstancedBufferAttribute(smoke, 4))
    const birds = cards((flocks.length / 4) * BIRDS)
    birds.setAttribute('flock', new THREE.InstancedBufferAttribute(flocks, 4, false, BIRDS))
    this.own.add(new THREE.Mesh(lights, this.materials.traffic), new THREE.Mesh(wisps, this.materials.smoke), new THREE.Mesh(birds, this.materials.bird))

    for (const big of [true, false]) {
      const list = Array.from({ length: boats.length / 2 }, (_, i) => i).filter((i) => boats[i * 2 + 1] > 0.6 === big)
      if (!list.length) continue
      const geometry = boatGeometry(big)
      const pose = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4)
      const trim = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3)
      pose.setUsage(THREE.DynamicDrawUsage)
      trim.setUsage(THREE.DynamicDrawUsage)
      geometry.setAttribute('pose', pose)
      geometry.setAttribute('trim', trim)
      const mesh = new THREE.Mesh(geometry, this.materials.boat)
      this.fleet.push({ mesh, pose, trim, boats: list })
      this.fleets.add(mesh)
    }
    for (const o of [...this.own.children, ...this.fleets.children]) o.frustumCulled = false
  }

  /** 每画一帧之前调用。看不见的整组跳过 */
  update(seconds: number) {
    const { uniforms: u, life } = this
    const [, , ...rest] = this.own.children
    const night = u.uNight.value as number
    this.fireworks.visible = u.uFire.value * night > 0.01
    this.lanterns.visible = u.uLamps.value * night > 0.01
    if (this.own.children[0]) this.own.children[0].visible = night > 0.02
    for (const birds of rest) birds.visible = night < 0.98
    // 长卷宽得多，要多放一些
    const wide = u.uFlat.value > 0.5
    ;(this.fireworks.geometry as THREE.InstancedBufferGeometry).instanceCount = SPARKS * (wide ? (this.modest ? 18 : 30) : 8)
    ;(this.lanterns.geometry as THREE.InstancedBufferGeometry).instanceCount = (this.modest ? 140 : 260) * (wide ? 2 : 1)
    if (!life) return
    const { routes, boats } = life
    for (const { pose, trim, boats: list } of this.fleet) {
      list.forEach((boat, i) => {
        const [length, size] = [boats[boat * 2], boats[boat * 2 + 1]]
        const pace = size > 0.6 ? 9 : 4.5 // 米每秒，比真船快一点，远看才觉得在走
        const at = (((boat * 0.618 + (seconds * pace) / length) % 1) + 1) % 1
        const read = (share: number) => {
          const place = (((share % 1) + 1) % 1) * STOPS
          const [a, t] = [Math.floor(place) % STOPS, place % 1]
          const b = (a + 1) % STOPS
          return [0, 1, 2, 3].map((k) => routes[(boat * STOPS + a) * 4 + k] * (1 - t) + routes[(boat * STOPS + b) * 4 + k] * t)
        }
        const [x, y, z, furled] = read(at)
        const [bow, stern] = [read(at + (16 * size) / length), read(at - (16 * size) / length)]
        pose.setXYZW(i, x, y, z, Math.atan2(bow[2] - stern[2], bow[0] - stern[0]))
        trim.setXYZ(i, size, furled, (boat * 0.618) % 1)
      })
      pose.needsUpdate = trim.needsUpdate = true
    }
  }

  clear() {
    this.life = null
    for (const mesh of [...this.own.children, ...this.fleets.children]) (mesh as THREE.Mesh).geometry.dispose()
    this.own.clear()
    this.fleets.clear()
    this.fleet = []
  }
}
