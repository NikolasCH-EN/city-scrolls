import * as THREE from 'three'
import { loadSky, planetsAt, type SkyMap, type Star } from './sky'
import * as shaders from './skyShaders'

/** 天上的星，叠在画好的画面上 */
export class Heavens {
  readonly group = new THREE.Group()
  map: SkyMap | null = null
  planets: Star[] = []
  private readonly points: THREE.ShaderMaterial
  private readonly strokes: THREE.ShaderMaterial
  private readonly wanderers: THREE.Points
  private loading: Promise<SkyMap> | null = null

  constructor(uniforms: Record<string, THREE.IUniform>) {
    const material = (vertexShader: string, fragmentShader: string) =>
      new THREE.ShaderMaterial({
        vertexShader, fragmentShader, uniforms, glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
        depthTest: false, depthWrite: false, transparent: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      })
    this.points = material(shaders.starVertex, shaders.starFragment)
    this.strokes = material(shaders.lineVertex, shaders.lineFragment)
    this.wanderers = new THREE.Points(this.dots([], () => 2), this.points)
    this.wanderers.frustumCulled = false
    this.group.add(this.wanderers)
  }

  private dots(stars: Star[], kind: (i: number) => number) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(stars.flatMap((s) => s.at.toArray())), 3))
    geometry.setAttribute('star', new THREE.BufferAttribute(new Float32Array(stars.flatMap((s, i) => [s.magnitude, s.tint, kind(i)])), 3))
    return geometry
  }

  /** 星表用到时才下载 */
  load(): Promise<SkyMap> {
    if (this.map) return Promise.resolve(this.map)
    this.loading ??= this.build().finally(() => (this.loading = null))
    return this.loading
  }

  private async build(): Promise<SkyMap> {
    const map = await loadSky()
    const member = new Set(map.groups.flatMap((g) => g.lines.flat()))
    const stars = new THREE.Points(this.dots(map.stars, (i) => (member.has(i) ? 1 : 0)), this.points)
    const [from, to, which]: number[][] = [[], [], []]
    map.groups.forEach((g, id) => {
      for (const line of g.lines)
        line.slice(1).forEach((b, i) => {
          if (b === line[i]) return
          from.push(...map.stars[line[i]].at.toArray())
          to.push(...map.stars[b].at.toArray())
          which.push(id, g.mansion < 0 ? 0 : 1)
        })
    })
    const card = new THREE.PlaneGeometry(2, 2)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.index = card.index
    geometry.setAttribute('position', card.getAttribute('position'))
    geometry.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(from), 3))
    geometry.setAttribute('to', new THREE.InstancedBufferAttribute(new Float32Array(to), 3))
    geometry.setAttribute('which', new THREE.InstancedBufferAttribute(new Float32Array(which), 2))
    const lines = new THREE.Mesh(geometry, this.strokes)
    stars.frustumCulled = lines.frustumCulled = false
    lines.name = 'lines'
    this.group.add(lines, stars)
    this.map = map
    return map
  }

  setPlanets(date: Date) {
    this.planets = planetsAt(date)
    this.wanderers.geometry.dispose()
    this.wanderers.geometry = this.dots(this.planets, () => 2)
  }

  /** 白天整组不画，不观星时不画连线 */
  show(night: number, chart: number) {
    this.group.visible = night > 0.05
    const lines = this.group.getObjectByName('lines')
    if (lines) lines.visible = chart > 0.01
  }
}
