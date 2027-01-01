import SunCalc from 'suncalc'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Atmosphere } from '../api/weather'
import type { City } from '../data/cities'
import type { Ground } from './data'
import { Cranes } from './crane'
import { FAR, NEAR } from './data'
import { direction, Flight, readCanopy } from './flight'
import { HALF, Handscroll, GAP, MELT, SPAN, TALL } from './handscroll'
import { between, tintAt } from './look'
import type { Show } from './festival'
import { Heavens } from './heavens'
import { Living } from './living'
import { Quality } from './quality'
import { tuningOf, type Tuning } from '../sound/tuning'
import * as shaders from './shaders'
import { foliageOf, type Season } from './season'
import { STYLES, type Style } from './styles'
import { sphereAt } from './sky'
import { sunAt, toDate } from './sun'
import { KIND, LANDMARK } from './mesher'
import { heightAt, terrainMesh } from './terrain'
import type { View } from './views'
import type { Model, Reply, Request } from './worker'

export interface Scene {
  city: City
  style: Style
  hour: number
  atmosphere: Atmosphere | null
  season: Season
  show: Show | null // 烟花或天灯，天黑以后才看得见
}

THREE.ColorManagement.enabled = false // 颜料按屏幕颜色直接调，不做线性空间换算

const { lerp, degToRad, radToDeg } = THREE.MathUtils
const SHADOW_HALF = 3400
const FLIGHT = 2600
const PAINTING = 7000 // 落笔成画要多久
const LENS = 40 // 镜头前多近的东西不画；骑鹤时鹤就在眼前，要小得多
const IDLE_INTERVAL = 30 // 镜头不动时只有水和云在慢慢动，约 30 帧就够，省电

// 靠左行驶的国家和地区，按时区认
const KEEP_LEFT = new RegExp(
  `^(${[
    'Australia/.*', 'Europe/(London|Dublin|Malta|Jersey|Guernsey|Isle_of_Man|Nicosia)', 'Pacific/(Auckland|Chatham|Fiji|Apia|Tongatapu|Guadalcanal|Port_Moresby|Bougainville|Tarawa|Nauru|Funafuti|Rarotonga|Niue|Norfolk|Pitcairn)',
    'Africa/(Johannesburg|Nairobi|Harare|Kampala|Dar_es_Salaam|Lusaka|Maputo|Windhoek|Gaborone|Blantyre|Maseru|Mbabane)', 'Indian/(Mauritius|Mahe|Maldives|Christmas|Cocos)', 'Atlantic/(Bermuda|Stanley|St_Helena)',
    'Asia/(Tokyo|Hong_Kong|Macau|Singapore|Kuala_Lumpur|Kuching|Bangkok|Jakarta|Pontianak|Makassar|Jayapura|Dili|Kolkata|Calcutta|Colombo|Dhaka|Karachi|Kathmandu|Katmandu|Thimphu|Brunei|Nicosia|Famagusta)',
    'America/(Jamaica|Barbados|Port_of_Spain|Nassau|Guyana|Paramaribo|Antigua|Dominica|Grenada|St_Kitts|St_Lucia|St_Vincent|Anguilla|Montserrat|Tortola|St_Thomas|Cayman|Grand_Turk)',
  ].join('|')})$`,
)

/** 每次都一样的随机数：双城合璧时，两张画布上的远山要对得上 */
function noiseTexture() {
  let seed = 7
  const data = Uint8Array.from({ length: 256 * 256 }, () => (seed = (seed * 48271) % 2147483647) >> 16)
  const texture = new THREE.DataTexture(data, 256, 256, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const color = () => ({ value: new THREE.Color() })
const makeUniforms = () => ({
  uTime: { value: 0 }, uNight: { value: 0 }, uShadow: { value: 1 }, uScale: { value: 1 },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, -1, 0) },
  uShadowMatrix: { value: new THREE.Matrix4() }, uShadowMap: { value: null as THREE.Texture | null },
  uMist: color(), uSkyTop: color(), uLight: color(), uShade: color(), uSilk: color(), uOchre: color(),
  uGreen: color(), uBlue: color(), uWater: color(), uInk: color(), uGold: color(), uSunColor: color(), uWhite: color(), uRed: color(), uPetal: color(), uMaple: color(),
  uBloom: { value: 0 }, uFresh: { value: 0 }, uAutumn: { value: 0 }, uBare: { value: 0 }, uPlum: { value: 0 },
  uMode: { value: 0 }, uStroke: { value: 1 }, uRipple: { value: 0 }, uLine: { value: 1 }, uDry: { value: 0 },
  uMistGain: { value: 1 }, uCloud: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uFog: { value: 0 },
  uNoise: { value: noiseTexture() },
  uNear: { value: null as THREE.Texture | null }, uFar: { value: null as THREE.Texture | null },
  uNearHalf: { value: NEAR }, uFarHalf: { value: FAR },
  uColor: { value: null as THREE.Texture | null }, uInfo: { value: null as THREE.Texture | null },
  uFlat: { value: 0 }, uGaze: { value: new THREE.Vector3() }, uAxis: { value: new THREE.Vector3() }, uEnd: { value: HALF },
  uOrigin: { value: new THREE.Vector2() }, uDisc: { value: new THREE.Vector3() }, uMetre: { value: 1 }, uJoint: { value: new THREE.Vector2() },
  uDraw: { value: 1 }, uCity: { value: 1 }, uSink: { value: 0 },
  uTraffic: { value: 0 }, uKeep: { value: 1 }, uHearth: { value: 0 }, uFire: { value: 0 }, uLamps: { value: 0 }, uFocus: { value: new THREE.Vector3() },
  uSphere: { value: new THREE.Matrix3() }, uChart: { value: 0 }, uPicked: { value: -1 }, uPuffs: { value: 0 },
  uPixel: { value: new THREE.Vector2() }, uInverse: { value: new THREE.Matrix4() },
})
const PAINT = {
  uMist: 'mist', uSkyTop: 'sky', uLight: 'light', uShade: 'shade', uSilk: 'silk', uOchre: 'ochre', uGreen: 'green', uBlue: 'blue',
  uWater: 'water', uInk: 'ink', uGold: 'gold', uSunColor: 'sun', uWhite: 'white', uRed: 'red', uPetal: 'petal', uMaple: 'maple',
} as const

function maskTexture(image: ImageBitmap) {
  const texture = new THREE.Texture(image)
  texture.flipY = false
  texture.colorSpace = THREE.NoColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** 三维场景：负责加载城市、渲染和镜头，不管界面 */
export class Stage {
  onLost = () => {}
  onUserMove = () => {}
  /** 落笔成画结束，或者被跳过 */
  onPainted = () => {}
  readonly modest = matchMedia('(pointer: coarse)').matches
  private readonly renderer: THREE.WebGLRenderer
  private readonly camera = new THREE.PerspectiveCamera(28, 1, LENS, 60_000) // 长焦，接近国画的平行透视
  private readonly controls: OrbitControls
  private readonly uniforms = makeUniforms()
  private readonly target: THREE.WebGLRenderTarget
  private readonly shadowTarget: THREE.WebGLRenderTarget
  private readonly shadowCamera = new THREE.OrthographicCamera(-SHADOW_HALF, SHADOW_HALF, SHADOW_HALF, -SHADOW_HALF, 100, 16_000)
  private readonly scene = new THREE.Scene()
  private readonly casters = new THREE.Scene()
  private readonly screen = new THREE.Scene()
  private readonly materials: Record<'terrain' | 'city' | 'tree' | 'cable', THREE.ShaderMaterial>
  private readonly living: Living
  readonly heavens: Heavens
  private sight: { azimuth: number; pitch: number; fov: number; home: THREE.Vector3 } | null = null // 观星时朝哪里看，以及原来的镜头位置
  private readonly cranes: Cranes | null = null
  private ride: { flight: Flight; home: THREE.Vector3; level: boolean } | null = null // 骑鹤
  private canopy: Ground = () => -1e4
  private breadth = 1 // 城市取景的远近
  private dwelling = false // 画的是某个地址
  settled = false // 已经认准是哪一栋，不再问
  private home: { from: number; seeds: Float32Array; sizes: Int8Array; top: THREE.Vector3 } | null = null // 染成朱红的那栋楼
  /** 挂画：镜头极慢地来回移，不用画得太勤 */
  drifting = false
  /** 骑鹤时停在半空，例如正在装裱 */
  hover = false
  private quality = new Quality()
  private partner: Stage | null = null // 双城合璧时接在左边的另一座城
  private asleep = false // 作为第二座城还没露面时，不占画布的显存
  private readonly observer: ResizeObserver
  private model = new THREE.Group()
  private shadows = new THREE.Group()
  private ground: Ground = () => 0
  private worker: Worker | null = null
  private flight: { from: THREE.Vector3; to: THREE.Vector3; start: number } | null = null
  private weather = { rain: 0, snow: 0, fog: 0, cloud: 0, fire: 0, lamps: 0, chart: 0 } // 目标值，画面逐渐靠近它
  private cloud = 0
  private sunlight = 1
  private shadowDirty = true
  private ready = false
  private last = 0
  private busyUntil = 0 // 这个时刻之前按满帧渲染
  private loadTime = 0
  private look = 0
  private haste = 1 // 作画的快慢
  private spinning = false
  private bare = { now: 0, to: 0, pace: 1 } // 见山：楼群隐去了多少
  private peak = 0 // 最高的楼有多高
  /** 听城用：每栋楼的位置和高度，格式见 score.ts */
  towers = new Float32Array()
  /** 听城用：琴怎么调弦 */
  tuning: Tuning = 'zheng'
  /** 市中心一带水面占多少，0~1 */
  wet = 0
  /** 横向长卷；不为空时用它的镜头 */
  scroll: Handscroll | null = null
  /** 长卷每画一帧之前调用，界面上的引首和拖尾跟着移动 */
  onScroll: ((scroll: Handscroll) => void) | null = null
  /** 观星时每画一帧之后调用，星名跟着天转 */
  onSky: (() => void) | null = null
  /** 每画一帧之后调用，画上的标签跟着动 */
  onView: (() => void) | null = null
  /** 检测页用：转动时每画一帧报告一次与上一帧的间隔 */
  onFrame: ((delta: number) => void) | null = null

  /** led 为真时自己不动，由主卷带着画 */
  constructor(private readonly container: HTMLElement, private readonly led = false) {
    const lean = led && this.modest // 手机上同时有两张画布，第二张省着用
    const size = lean ? 1024 : this.modest ? 2048 : 4096
    this.renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.autoClear = false
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.domElement.className = 'block size-full touch-none'
    container.append(this.renderer.domElement)
    this.renderer.domElement.addEventListener('webglcontextlost', () => this.onLost())

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, minDistance: 700, maxDistance: 9000, minPolarAngle: 0.35, maxPolarAngle: 1.5, autoRotateSpeed: 0.35 })
    this.controls.addEventListener('start', () => {
      this.flight = null
      this.hurry()
      this.onUserMove()
    })
    this.controls.addEventListener('change', () => (this.busyUntil = performance.now() + 400))

    this.shadowTarget = new THREE.WebGLRenderTarget(size, size, {
      depthTexture: new THREE.DepthTexture(size, size, THREE.FloatType),
      colorSpace: THREE.NoColorSpace,
    })
    this.casters.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
    this.uniforms.uShadowMap.value = this.shadowTarget.depthTexture
    this.target = new THREE.WebGLRenderTarget(1, 1, { count: 2, samples: lean ? 2 : 4, type: THREE.HalfFloatType })
    this.uniforms.uColor.value = this.target.textures[0]
    this.uniforms.uInfo.value = this.target.textures[1]

    const material = (vertexShader: string, fragmentShader: string) =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, glslVersion: THREE.GLSL3, side: THREE.DoubleSide })
    this.materials = {
      terrain: material(shaders.terrainVertex, shaders.terrainFragment),
      city: material(shaders.cityVertex, shaders.cityFragment),
      tree: material(shaders.treeVertex, shaders.treeFragment),
      cable: material(shaders.cableVertex, shaders.cableFragment),
    }
    const fullscreen = (m: THREE.ShaderMaterial) => {
      m.depthTest = m.depthWrite = false
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
      mesh.frustumCulled = false
      mesh.renderOrder = -1
      return mesh
    }
    this.screen.add(fullscreen(material(shaders.screenVertex, shaders.composeFragment)))
    this.scene.add(fullscreen(material(shaders.skyVertex, shaders.skyFragment)))

    this.living = new Living(this.uniforms, this.scene, this.modest)
    this.heavens = new Heavens(this.uniforms)
    this.living.overlay.add(this.heavens.group)
    if (!led) this.cranes = new Cranes(this.uniforms, this.scene, this.living.overlay, this.modest)
    this.heavens.group.renderOrder = -1

    this.observer = new ResizeObserver(() => {
      this.resize()
      if (this.ready) this.render()
    })
    this.observer.observe(container)
    this.resize()
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.worker?.terminate()
    this.observer.disconnect()
    this.controls.dispose()
    this.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.container.replaceChildren()
  }

  /**
   * 加载城市。模型备好后先定住旧画面，再调用 commit 让界面和场景参数一起换过去，最后溶解。
   * paint 为真时从一张白纸开始画。期间又加载别的城市时，这一次作废，返回 null。
   */
  load(city: City, paint: boolean, commit: () => View): Promise<Model['stats'] | null> {
    this.worker?.terminate()
    const began = performance.now()
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    return new Promise((resolve, reject) => {
      const finish = () => {
        worker.terminate()
        if (this.worker === worker) this.worker = null
      }
      worker.onerror = (e) => {
        finish()
        reject(new Error(e.message))
      }
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (this.worker !== worker) return resolve(null)
        finish()
        if ('error' in data) return reject(new Error(data.error))
        this.transition(() => {
          this.install(data.model)
          this.controls.minDistance = city.home ? 300 : 700
          this.dwelling = city.home === true
          if (city.home) this.settleHome()
          this.resize()
          const view = this.clearSight(commit())
          this.uniforms.uDraw.value = paint ? 0 : 1
          this.haste = 1
          this.camera.position.copy(this.positionOf(paint ? view : { ...view, distance: view.distance * 1.25 }))
          if (paint) this.flight = null
          else this.flyTo(view)
        })
        this.loadTime = performance.now() - began
        resolve(data.model.stats)
      }
      const request: Request = { city, modest: this.modest }
      worker.postMessage(request)
    })
  }

  private get buildings() {
    return (this.model.children[1] as THREE.Mesh<THREE.BufferGeometry>).geometry.attributes
  }

  /** 把第 vertex 个顶点所在的楼染成朱红，原来那栋恢复原样。同一栋楼的顶点挨在一起，种子相同 */
  private claim(vertex: number): boolean {
    const { info, face, position } = this.buildings
    const [i, f] = [info.array as Float32Array, face.array as Int8Array]
    const kind = Math.floor(i[vertex * 4 + 3])
    if (kind === KIND.deck) return false
    this.stain(false)
    const seedAt = (v: number) => i[v * 4 + 3] % 1
    const seed = seedAt(vertex)
    const same = (v: number) => Math.abs(seedAt(v) - seed) < 1e-5
    let [from, to] = [vertex, vertex + 1]
    while (from > 0 && same(from - 1)) from--
    while (to < info.count && same(to)) to++
    const list = Array.from({ length: to - from }, (_, k) => from + k)
    const box = new THREE.Box3()
    for (const v of list) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, v))
    const top = box.getCenter(new THREE.Vector3()).setY(box.max.y)
    this.home = { from, seeds: Float32Array.from(list, (v) => i[v * 4 + 3]), sizes: Int8Array.from(list, (v) => f[v * 4 + 3]), top }
    this.stain(true)
    this.wake()
    return true
  }

  /** 自己家染成朱红，或者恢复成普通的楼 */
  private stain(on: boolean) {
    if (!this.home) return
    const { info, face } = this.buildings
    const { from, seeds, sizes } = this.home
    seeds.forEach((seed, k) => {
      info.array[(from + k) * 4 + 3] = on ? Math.floor(seed) + LANDMARK : seed
      face.array[(from + k) * 4 + 3] = on ? 127 : sizes[k]
    })
    for (const attribute of [info, face] as THREE.BufferAttribute[]) {
      attribute.addUpdateRange(from * 4, seeds.length * 4)
      attribute.needsUpdate = true
    }
  }

  /** 画的是某个地址时，先认定正中间的那栋楼；正中间没有，就找 150 米内最近的 */
  private settleHome() {
    const { position, info, face } = this.buildings
    const [p, i, f] = [position.array, info.array, face.array]
    let [inside, high, nearest, close] = [-1, -Infinity, -1, 150]
    for (let v = 0; v < position.count; v += 3) {
      const [ax, az, bx, bz, cx, cz] = [p[v * 3], p[v * 3 + 2], p[v * 3 + 3], p[v * 3 + 5], p[v * 3 + 6], p[v * 3 + 8]]
      const far = Math.hypot(ax, az)
      if (far > 400 || Math.floor(i[v * 4 + 3]) === KIND.deck) continue
      if (far < close) [nearest, close] = [v, far]
      if (f[v * 4 + 1] < 20 || p[v * 3 + 1] <= high) continue
      const sides = [ax * bz - bx * az, bx * cz - cx * bz, cx * az - ax * cz]
      if (sides.every((s) => s >= 0) || sides.every((s) => s <= 0)) [inside, high] = [v, p[v * 3 + 1]]
    }
    const found = inside >= 0 ? inside : nearest
    if (found >= 0) this.claim(found)
  }

  /** 点画面上的一处（像素），把那栋楼认作自己家。没点到楼时返回 false */
  pickHome(x: number, y: number): boolean {
    if (this.scroll || this.bare.now > 0.01) return false
    const { clientWidth: width, clientHeight: height } = this.container
    const caster = new THREE.Raycaster()
    caster.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera)
    const [hit] = caster.intersectObject(this.model.children[1], false)
    return hit?.faceIndex != null && this.claim(hit.faceIndex * 3)
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement
  }
  /** 有没有认定自己家 */
  get housed(): boolean {
    return this.home !== null
  }

  /** 自己家的楼顶在画面的哪里，0~1；没有认定或在镜头后面时为 null */
  get homeSpot(): { x: number; y: number } | null {
    if (!this.home || this.scroll || this.sight || this.bare.now > 0.6) return null
    const p = this.home.top.clone().setY(this.home.top.y + 4).applyMatrix4(this.camera.matrixWorldInverse)
    if (p.z > -10) return null
    p.applyMatrix4(this.camera.projectionMatrix)
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } : null
  }

  private clear() {
    this.living.clear()
    this.home = null
    this.settled = false
    for (const group of [this.model, this.shadows]) {
      group.removeFromParent()
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose()
      })
    }
    for (const mask of [this.uniforms.uNear, this.uniforms.uFar]) {
      ;(mask.value?.image as ImageBitmap | undefined)?.close()
      mask.value?.dispose()
      mask.value = null
    }
  }

  private install({ height, buildings, trees, nearMask, farMask, peak, towers, wet, life, canopy }: Model) {
    this.clear()
    Object.assign(this, { towers, wet })
    this.peak = peak
    this.bare = { now: 0, to: 0, pace: 1 }
    this.sink()
    this.living.install(life)
    this.uniforms.uNear.value = maskTexture(nearMask)
    this.uniforms.uFar.value = maskTexture(farMask)
    this.ground = heightAt(height)
    this.canopy = readCanopy(canopy)

    const mesh = terrainMesh(height)
    const terrain = new THREE.BufferGeometry()
    terrain.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3))
    terrain.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 4, true))
    terrain.setIndex(new THREE.BufferAttribute(mesh.index, 1))
    const city = new THREE.BufferGeometry()
    city.setAttribute('position', new THREE.BufferAttribute(buildings.position, 3))
    city.setAttribute('face', new THREE.BufferAttribute(buildings.normal, 4, true))
    city.setAttribute('info', new THREE.BufferAttribute(buildings.info, 4))
    const cables = new THREE.BufferGeometry()
    cables.setAttribute('position', new THREE.BufferAttribute(buildings.cables, 3))
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)
    const forest = new THREE.InstancedBufferGeometry()
    forest.index = card.index
    forest.setAttribute('position', card.getAttribute('position'))
    forest.setAttribute('uv', card.getAttribute('uv'))
    forest.setAttribute('tree', new THREE.InstancedBufferAttribute(trees, 4))

    this.model = new THREE.Group()
    this.model.add(
      new THREE.Mesh(terrain, this.materials.terrain),
      new THREE.Mesh(city, this.materials.city),
      new THREE.LineSegments(cables, this.materials.cable),
      new THREE.Mesh(forest, this.materials.tree),
    )
    this.shadows = new THREE.Group()
    this.shadows.add(new THREE.Mesh(terrain), new THREE.Mesh(city))
    for (const o of [...this.model.children, ...this.shadows.children]) o.frustumCulled = false
    this.scene.add(this.model)
    this.casters.add(this.shadows)

    // 看向市中心地面以上一点
    let sum = 0
    for (let x = -400; x <= 400; x += 200) for (let z = -400; z <= 400; z += 200) sum += this.ground(x, z)
    this.controls.target.set(0, sum / 25 + 55, 0)
    this.shadowDirty = true
    if (!this.ready) {
      this.ready = true
      if (!this.led) this.renderer.setAnimationLoop(this.frame)
    }
  }

  /** 时间、风格、天气。重复调用没有额外开销 */
  setScene({ city, style, hour, atmosphere, season, show }: Scene) {
    const { uniforms: u } = this
    this.look = city.look
    this.breadth = city.zoom ?? 1
    this.tuning = tuningOf(city)
    const { azimuth, altitude } = sunAt(city, hour)
    const tint = tintAt(style, altitude, azimuth < 180)
    for (const [name, key] of Object.entries(PAINT)) u[name as keyof typeof PAINT].value.set(tint[key])
    const { brush } = style
    u.uMode.value = STYLES.indexOf(style)
    u.uStroke.value = brush.stroke
    u.uRipple.value = brush.ripple
    u.uLine.value = brush.line
    u.uDry.value = brush.dry
    u.uMistGain.value = brush.mist
    u.uCloud.value = brush.cloud
    const { bloom, fresh, autumn, bare, plum } = foliageOf(city, season)
    u.uBloom.value = bloom
    u.uFresh.value = fresh
    u.uAutumn.value = autumn
    u.uBare.value = bare
    u.uPlum.value = plum

    const date = toDate(city.tz, hour)
    u.uSphere.value.copy(sphereAt(city, hour))
    this.heavens.setPlanets(date)
    const m = SunCalc.getMoonPosition(date, city.center[1], city.center[0])
    const moonAltitude = radToDeg(m.altitude)
    u.uMoon.value.copy(direction(radToDeg(m.azimuth) + 180, moonAltitude))
    // 太阳落山后改由月亮投影；月亮也没升起时没有影子
    const moonlit = altitude < -4
    const source = moonlit ? u.uMoon.value : direction(azimuth, Math.max(altitude, 0.5))
    this.sunlight = moonlit ? (moonAltitude > 3 ? 0.45 : 0) : between(-4, 6, altitude)
    u.uNight.value = between(1, -7, altitude)
    if (u.uNight.value > 0.05 && !this.led) this.heavens.load().then(() => this.wake(), (e) => console.warn('星表没有取到', e))

    // 做饭的时辰：日出和日落前后。冬天要取暖，整天都有几家
    u.uHearth.value = Math.max(0.18 + bare * 0.3, between(-9, -2, altitude) * between(18, 9, altitude)) * (1 - u.uNight.value * 0.5)
    u.uKeep.value = KEEP_LEFT.test(city.tz) ? -1 : 1
    // 傍晚车最多，后半夜最少
    u.uTraffic.value = 0.3 + 0.7 * Math.max(between(4.5, 7, hour) * between(26, 22, hour), between(1.5, 0, hour) * 0.4)

    if (!source.equals(u.uSun.value)) {
      u.uSun.value.copy(source)
      this.aimShadow()
    }

    const { kind, strength, cloud } = atmosphere ?? { kind: 'clear', strength: 0, cloud: 0 }
    this.weather = {
      rain: kind === 'rain' ? strength : 0,
      snow: kind === 'snow' ? 0.4 + strength * 0.6 : 0,
      fog: kind === 'fog' ? 1 : kind === 'clear' ? 0 : 0.35 + strength * 0.25,
      cloud,
      fire: show === 'fireworks' ? 1 : 0,
      lamps: show === 'lanterns' ? 1 : 0,
      chart: this.sight ? 1 : 0,
    }
  }

  /** 影子的范围：平时只管市中心，长卷要管到两头 */
  private aimShadow() {
    const { shadowCamera: camera, uniforms: u } = this
    const half = this.scroll ? HALF : SHADOW_HALF
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half })
    camera.updateProjectionMatrix()
    camera.position.copy(u.uSun.value).multiplyScalar(8000)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    u.uShadowMatrix.value
      .makeTranslation(0.5, 0.5, 0.5)
      .multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5))
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
    this.shadowDirty = true
  }

  /** 展开或收起长卷 */
  unroll(on: boolean) {
    this.flight = null
    this.scroll = null
    this.finish()
    if (on) {
      this.scroll = new Handscroll()
      this.scroll.aim(this.look, this.controls.target.y)
      this.uniforms.uGaze.value.copy(this.scroll.gaze)
      this.uniforms.uAxis.value.copy(this.scroll.axis)
    }
    this.stain(!on) // 长卷会整幅存下来给别人看，不点出自己家
    this.controls.enabled = !on
    this.uniforms.uFlat.value = on ? 1 : 0
    this.uniforms.uOrigin.value.set(0, 0)
    this.aimShadow()
    this.resize()
    this.quality.reset()
  }

  /** 双城合璧：在左边接上另一座城，null 表示拆开 */
  join(partner: Stage | null) {
    this.partner = partner
    const middle = HALF + GAP / 2
    this.uniforms.uJoint.value.set(-middle, partner ? 1 : 0)
    if (partner) {
      partner.uniforms.uJoint.value.set(middle, 1)
      partner.quality = this.quality
      partner.resize()
    }
    if (!this.scroll) return
    this.scroll.extra = partner ? SPAN : 0
    this.scroll.moveTo(this.scroll.at)
    this.wake()
  }

  /** 跟着主卷画一帧。返回接缝左右两边在画面上的位置，0 是最左，1 是最右 */
  private accompany(lead: Handscroll, delta: number, now: number): [from: number, to: number] {
    const { scroll, container } = this
    const at = (metres: number) => (metres - lead.at) / lead.visible + 0.5
    const [from, to] = [at(-HALF - GAP / 2 - MELT), at(-HALF - GAP / 2 + MELT)]
    if (!scroll) return [from, to]
    const shown = to > 0
    container.style.visibility = shown ? 'visible' : 'hidden'
    if (this.asleep === shown) {
      this.asleep = !shown
      this.resize()
    }
    if (!shown) return [from, to]
    container.style.maskImage = `linear-gradient(90deg, #000 ${from * 100}%, transparent ${to * 100}%)`
    scroll.at = lead.at + SPAN
    scroll.frame(scroll.at - lead.visible / 2, scroll.at + lead.visible / 2)
    this.uniforms.uOrigin.value.x = Math.round((scroll.at - lead.visible / 2 + HALF) * (container.clientHeight / TALL))
    this.evolve(delta)
    this.uniforms.uTime.value = now / 1000
    this.render()
    return [from, to]
  }

  /** 把长卷的画心画成一张图，分段渲染后拼起来 */
  captureScroll(height: number, left = -HALF, right = HALF): HTMLCanvasElement {
    const { scroll } = this
    if (!scroll) throw new Error('长卷没有展开')
    // 另一座城没露面时，天气和楼群还停在旧的样子
    this.settle()
    this.bare.now = this.bare.to
    this.sink()
    const metre = height / TALL
    const width = Math.round((right - left) * metre)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const [TILE, EDGE] = [2048, 24] // 每段两边多画一点再裁掉，勾线才接得上
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(TILE + EDGE * 2, height, false)
    this.frameTo(TILE + EDGE * 2, height, 900)
    for (let x = 0; x < width; x += TILE) {
      scroll.frame((x - EDGE) / metre + left, (x + TILE + EDGE) / metre + left)
      this.uniforms.uOrigin.value.set((x - EDGE + (left + HALF) * metre) / this.uniforms.uScale.value, 0)
      this.render()
      ctx.drawImage(this.renderer.domElement, EDGE, 0, TILE, height, x, 0, TILE, height)
    }
    this.resize()
    this.render()
    this.quality.reset()
    return canvas
  }

  /** 把现在的画面留在上面，换好之后慢慢淡去 */
  transition(change: () => void) {
    if (!this.ready) return change()
    this.render()
    const old = this.copy()
    old.className = 'pointer-events-none absolute inset-0 size-full'
    change()
    this.settle()
    this.render()
    this.container.querySelectorAll('[data-old]').forEach((e) => e.remove())
    old.dataset.old = ''
    this.container.append(old)
    old.animate({ opacity: [1, 0] }, { duration: 900, easing: 'ease-in-out' }).onfinish = () => old.remove()
    this.quality.reset()
  }

  private copy(): HTMLCanvasElement {
    const source = this.renderer.domElement
    const canvas = document.createElement('canvas')
    canvas.width = source.width
    canvas.height = source.height
    canvas.getContext('2d')!.drawImage(source, 0, 0)
    return canvas
  }

  set turning(on: boolean) {
    this.spinning = on
  }

  /** 几笔带过，马上画完 */
  hurry() {
    this.haste = 14
  }

  /** 不等了，直接是画好的样子 */
  finish() {
    if (this.uniforms.uDraw.value === 1) return
    this.uniforms.uDraw.value = 1
    this.onPainted()
  }

  /** 见山：amount 为 1 时楼群全部隐去，duration 是从头到尾要多少毫秒 */
  reveal(amount: number, duration: number) {
    Object.assign(this.bare, { to: amount, pace: 1 / duration })
  }

  /** 楼群整体往地下沉，矮的先不见，高楼留到最后 */
  private sink() {
    const { now } = this.bare
    const { uniforms: u } = this
    u.uCity.value = 1 - now
    u.uSink.value = (this.peak * 1.1 + 120) * now ** 3
    const [, city] = this.shadows.children
    if (city) city.position.y = -u.uSink.value
    this.shadowDirty = true
  }

  /** 检测页用：这台设备和当前画面的情况 */
  describe() {
    const gl = this.renderer.getContext()
    const detail = gl.getExtension('WEBGL_debug_renderer_info')
    const { width, height } = this.renderer.domElement
    return {
      loadTime: this.loadTime,
      clarity: this.quality.scale,
      width,
      height,
      // 浏览器给的是 “ANGLE (厂商, 型号 (编号) Direct3D11 …, …)”，只留型号
      graphics: String(gl.getParameter(detail ? detail.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \([^,]*, (.*?)( \(0x|,| Direct3D| OpenGL).*$/, '$1'),
    }
  }

  /** 观星：站到城边低处，抬头看天。再调用一次回到原来的地方 */
  gaze(on: boolean) {
    if (on === (this.sight !== null)) return
    this.flight = null
    this.finish()
    const { camera, controls, uniforms: u } = this
    if (this.sight) {
      camera.position.copy(this.sight.home)
      this.sight = null
    } else {
      const home = camera.position.clone()
      const spot = controls.target.clone().add(direction(this.look + 180, 0).multiplyScalar(2300))
      let floor = 0
      for (let d = 0; d < 1200; d += 60) floor = Math.max(floor, this.ground(spot.x + ((controls.target.x - spot.x) * d) / 2300, spot.z + ((controls.target.z - spot.z) * d) / 2300))
      camera.position.set(spot.x, floor + 130, spot.z)
      this.sight = { azimuth: this.look, pitch: 0, fov: 0, home }
      this.zoomSky(0)
      this.sight.pitch = this.sight.fov * 0.31
      this.turnSky(0, 0)
    }
    this.weather.chart = on ? 1 : 0
    u.uPicked.value = -1
    controls.enabled = !on
    if (!on) controls.update()
    this.resize()
    this.wake()
  }

  /** 观星时转动视线，单位是屏幕像素 */
  turnSky(dx: number, dy: number) {
    const { sight } = this
    if (!sight) return
    const degrees = sight.fov / this.container.clientHeight
    sight.azimuth -= (dx * degrees) / Math.max(0.25, Math.cos(degToRad(sight.pitch)))
    sight.pitch = Math.min(88, Math.max(4, sight.pitch + dy * degrees))
    this.camera.lookAt(this.camera.position.clone().add(direction(sight.azimuth, sight.pitch)))
    this.wake()
  }

  /** 观星时拉近拉远，times 为 0 时回到平常的视野 */
  zoomSky(times: number) {
    const { sight } = this
    if (!sight) return
    sight.fov = times ? Math.min(85, Math.max(22, sight.fov * times)) : this.camera.aspect < 1 ? 72 : 55
    this.camera.fov = sight.fov
    this.camera.updateProjectionMatrix()
    this.wake()
  }

  /** 正朝哪里看（度） */
  get facing() {
    return this.sight && { azimuth: ((this.sight.azimuth % 360) + 360) % 360, pitch: this.sight.pitch }
  }

  /** 天上的一点在画面的哪里（像素）；up 是离地平多高的正弦。在身后时返回 null */
  locateSky(at: THREE.Vector3, horizontal = false): { x: number; y: number; up: number } | null {
    const dir = at.clone()
    if (!horizontal) dir.applyMatrix3(this.uniforms.uSphere.value)
    const up = dir.y
    const p = dir.multiplyScalar(45_000).add(this.camera.position).applyMatrix4(this.camera.matrixWorldInverse)
    if (p.z > -1) return null
    p.applyMatrix4(this.camera.projectionMatrix)
    return { x: ((p.x + 1) / 2) * this.container.clientWidth, y: ((1 - p.y) / 2) * this.container.clientHeight, up }
  }

  /** 月亮在哪个方向；沉到地平线下时 y 为负 */
  get moon(): THREE.Vector3 {
    return this.uniforms.uMoon.value
  }

  /** 看不看得见星；看不见时是因为天亮还是天气 */
  get sky(): 'starry' | 'bright' | 'veiled' {
    const { uNight, uRain, uSnow, uFog } = this.uniforms
    if (uNight.value <= 0.4) return 'bright'
    return Math.max(uRain.value, uSnow.value, uFog.value) > 0.35 ? 'veiled' : 'starry'
  }

  /** 点亮第几个星官，-1 为不点 */
  pick(group: number) {
    this.uniforms.uPicked.value = group
    this.wake()
  }

  /** 楼顶或地面有多高；见山时楼沉到地下，就只剩地面 */
  private readonly clearance: Ground = (x, z) => Math.max(this.ground(x, z), this.canopy(x, z) - this.uniforms.uSink.value)

  /** 骑鹤：从城边飞进来。再调用一次回到原来的地方 */
  mount(on: boolean) {
    if (on === (this.ride !== null) || !this.cranes) return
    this.flight = null
    this.hover = false
    this.finish()
    const { camera, controls } = this
    if (this.ride) {
      camera.position.copy(this.ride.home)
      camera.up.set(0, 1, 0)
      this.ride = null
    } else {
      const flight = new Flight(this.clearance, controls.target, 1550 * this.breadth ** 0.6, this.look)
      this.ride = { flight, home: camera.position.clone(), level: matchMedia('(prefers-reduced-motion: reduce)').matches }
      this.soar(0)
    }
    this.cranes.visible = on
    if (this.ride) this.cranes.pose(this.ride.flight, this.clearance, 0)
    camera.near = on ? 5 : LENS
    controls.enabled = !on
    if (!on) controls.update()
    this.resize()
    this.wake()
  }

  /** 骑鹤的操作：左右、上下都是 -1~1，rush 是加快 */
  steer(turn: number, rise: number, rush: boolean) {
    if (this.ride) Object.assign(this.ride.flight, { turn, rise, rush })
  }

  /** 鹤往前飞一步，镜头跟上 */
  private soar(seconds: number) {
    const { camera, ride } = this
    if (!ride) return
    const { flight } = ride
    if (seconds) {
      flight.tick(seconds)
      this.cranes!.pose(flight, this.clearance, seconds)
    }
    camera.position.copy(flight.camera)
    // 转弯时镜头跟着侧一点；系统设了减少动态效果就保持水平
    const ahead = direction(flight.heading, 0)
    camera.up.set(0, 1, 0).applyAxisAngle(ahead, ride.level ? 0 : degToRad(flight.bank * 0.28))
    camera.lookAt(flight.aim)
  }

  flyTo(view: View) {
    if (this.sight || this.ride) return
    this.flight = { from: this.camera.position.clone(), to: this.positionOf(this.clearSight(view)), start: performance.now() }
  }

  private positionOf({ from, tilt, distance }: View) {
    return direction(from, tilt).multiplyScalar(distance).add(this.controls.target)
  }

  /** 视线被山挡住时抬高镜头 */
  private clearSight(view: View): View {
    for (let tilt = view.tilt; tilt < 40; tilt += 2) {
      const position = this.positionOf({ ...view, tilt })
      const blocked = Array.from({ length: 30 }, (_, i) => position.clone().lerp(this.controls.target, i / 34)).some(
        (p) => p.y < this.ground(p.x, p.z) + 25,
      )
      if (!blocked) return { ...view, tilt }
    }
    return { ...view, tilt: 40 }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container
    if (!width || !height) return
    if (this.asleep) {
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(1, 1, false)
      this.target.setSize(1, 1)
      return
    }
    const ratio = Math.min(devicePixelRatio, 2) * this.quality.scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.frameTo(Math.floor(width * ratio), Math.floor(height * ratio), height)
    // 手机下半屏是按钮，把自己家往上挪一点，别被挡住
    if (this.dwelling && width < height && !this.ride && !this.sight) this.camera.setViewOffset(width, height, 0, height * 0.13, width, height)
    this.scroll?.resize(width / height)
  }

  /** 渲染尺寸。cssHeight 是画面按多高来看的，决定线条和纸纹的粗细 */
  private frameTo(width: number, height: number, cssHeight: number) {
    this.target.setSize(width, height)
    const scale = height / cssHeight
    this.uniforms.uScale.value = scale
    this.uniforms.uPixel.value.set(1 / width, 1 / height).multiplyScalar(Math.max(1, scale * 0.85))
    this.camera.clearViewOffset()
    this.camera.aspect = width / height
    this.uniforms.uMetre.value = height / scale / TALL
    if (this.scroll) {
      // 日月画在离左端两成多的地方
      const perMetre = height / scale / TALL
      this.uniforms.uDisc.value.set(HALF * 2 * perMetre * 0.23, (height / scale) * 0.84, (height / scale) * 0.045)
    }
    // 竖屏时拉宽视角，避免两侧被裁掉太多
    const [tall, wide] = this.ride ? [64, 46] : [42, 28]
    this.camera.fov = this.sight?.fov ?? (this.camera.aspect < 1 ? tall : wide)
    this.camera.updateProjectionMatrix()
  }

  /** 按指定像素尺寸重画当前视角，用于海报。marked 为真才点出自己家，home 是它在图上的位置 */
  capture(width: number, height: number, marked: boolean): { picture: HTMLCanvasElement; home: { x: number; y: number } | null } {
    if (!this.ready) throw new Error('画面还没有准备好')
    this.finish()
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(width, height, false)
    this.frameTo(width, height, 900)
    this.stain(marked)
    this.render()
    const picture = this.copy()
    const home = marked ? this.homeSpot : null
    this.stain(true)
    this.resize()
    this.render()
    this.quality.reset()
    return { picture, home }
  }

  /** 天气立刻到位，不渐变 */
  private settle() {
    this.approach(1)
  }

  private approach(t: number) {
    const { uniforms: u, weather: w } = this
    u.uRain.value = lerp(u.uRain.value, w.rain, t)
    u.uSnow.value = lerp(u.uSnow.value, w.snow, t)
    u.uFog.value = lerp(u.uFog.value, w.fog, t)
    u.uFire.value = lerp(u.uFire.value, w.fire, t)
    u.uLamps.value = lerp(u.uLamps.value, w.lamps, t)
    u.uChart.value = lerp(u.uChart.value, w.chart, t)
    this.cloud = lerp(this.cloud, w.cloud, t)
    u.uShadow.value = this.sunlight * (1 - this.cloud * 0.75) // 阴天影子淡
  }

  private frame = (now: number) => {
    const delta = now - this.last
    const { scroll, bare } = this
    const { uDraw } = this.uniforms
    const painting = uDraw.value < 1
    const drift = this.drifting && !this.spinning
    this.controls.autoRotate = (this.spinning || drift) && !painting
    this.controls.autoRotateSpeed = drift ? 0.07 * Math.cos(now / 57_000) : 0.35 // 六分钟一个来回，左右各约 24 度
    const soaring = this.ride !== null && !this.hover
    const moving = painting || soaring || bare.now !== bare.to || (scroll ? scroll.speed !== 0 || scroll.playing || now < this.busyUntil : this.flight !== null || this.controls.autoRotate || now < this.busyUntil)
    if ((!moving || (drift && !painting)) && delta < IDLE_INTERVAL) return
    this.last = now
    if (moving && !drift && this.quality.tick(delta)) {
      this.resize()
      this.partner?.resize()
    }
    if (moving) this.onFrame?.(delta)
    else this.quality.reset()
    if (painting) {
      uDraw.value = Math.min(1, uDraw.value + (Math.min(delta, 100) / PAINTING) * this.haste)
      if (uDraw.value === 1) this.onPainted()
    }
    this.evolve(delta)

    if (scroll) {
      scroll.tick(Math.min(delta, 100) / 1000)
      this.uniforms.uOrigin.value.x = Math.round((scroll.at - scroll.visible / 2 + HALF) * (this.container.clientHeight / TALL))
      const [covered] = this.partner?.accompany(scroll, delta, now) ?? [0]
      this.onScroll?.(scroll)
      this.uniforms.uTime.value = now / 1000
      if (covered < 1) this.render() // 画面全是另一座城时不用画
      return
    }
    if (this.sight) {
      this.uniforms.uTime.value = now / 1000
      this.render()
      this.onSky?.()
      return
    }
    if (this.ride) {
      if (soaring) this.soar(Math.min(delta, 100) / 1000)
      this.uniforms.uTime.value = now / 1000
      this.render()
      return
    }
    if (this.flight) {
      const { from, to, start } = this.flight
      const t = Math.min(1, Math.max(0, (now - start) / FLIGHT))
      const e = t * t * (3 - 2 * t)
      // 绕着目标转过去，而不是直线穿过城市
      const a = new THREE.Spherical().setFromVector3(from.clone().sub(this.controls.target))
      const b = new THREE.Spherical().setFromVector3(to.clone().sub(this.controls.target))
      const turn = ((((b.theta - a.theta) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI
      this.camera.position
        .setFromSpherical(new THREE.Spherical(lerp(a.radius, b.radius, e), lerp(a.phi, b.phi, e), a.theta + turn * e))
        .add(this.controls.target)
      if (t === 1) this.flight = null
    }
    this.controls.update(Math.min(delta, 100) / 1000)
    // 不钻进山里
    const { position } = this.camera
    const floor = this.ground(position.x, position.z) + 60
    if (position.y < floor) {
      position.y = floor
      this.camera.lookAt(this.controls.target)
    }
    this.uniforms.uTime.value = now / 1000
    this.render()
  }

  /** 天气和见山慢慢变过去 */
  private evolve(delta: number) {
    const { bare } = this
    this.approach(1 - Math.exp(-delta / 700))
    if (bare.now === bare.to) return
    const step = Math.min(delta, 100) * bare.pace
    bare.now += Math.min(step, Math.max(-step, bare.to - bare.now))
    this.sink()
  }

  /** 马上按满帧画一会儿，拖动长卷时用 */
  wake() {
    this.busyUntil = performance.now() + 400
  }

  private render() {
    const camera = this.scroll?.camera ?? this.camera
    camera.updateMatrixWorld()
    this.uniforms.uFocus.value.set(this.led ? 1 : 0, this.scroll ? SPAN : 2600, this.controls.target.y)
    this.living.update(this.uniforms.uTime.value)
    this.heavens.show(this.scroll ? 0 : this.uniforms.uNight.value, this.uniforms.uChart.value)
    this.uniforms.uInverse.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    if (this.shadowDirty) {
      this.shadowDirty = false
      this.renderer.setRenderTarget(this.shadowTarget)
      this.renderer.clear()
      this.renderer.render(this.casters, this.shadowCamera)
    }
    this.renderer.setRenderTarget(this.target)
    this.renderer.clear()
    this.renderer.render(this.scene, camera)
    this.renderer.setRenderTarget(null)
    this.renderer.render(this.screen, camera)
    this.renderer.render(this.living.overlay, camera)
    this.onView?.()
  }
}
