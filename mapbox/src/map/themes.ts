import type {
  ExpressionSpecification,
  FogSpecification,
  LightsSpecification,
  RainSpecification,
  SnowSpecification,
  StyleSpecification,
} from 'mapbox-gl'
import type { Atmosphere } from '../api/weather'
import type { City } from '../data/cities'
import { heightExpression, randomById } from './buildingHeight'
import { FACADE_LEVELS, facadeId, type FacadeSet } from './facades'
import { clamp, dayness, goldenness, isDark, mix, mixColor } from './sky'
import { sunAt } from './sun'

export type ThemeId = 'real' | 'clay' | 'neon'
export const THEMES: { id: ThemeId; name: string }[] = [
  { id: 'real', name: '真实' },
  { id: 'clay', name: '白模' },
  { id: 'neon', name: '霓虹' },
]

export interface Scene {
  city: City
  themeId: ThemeId
  hour: number
  atmosphere: Atmosphere | null
}

type Layers = StyleSpecification['layers']

/** 白模是棚拍效果，太阳再低也保持一盏斜射的灯 */
function sunOf({ city, themeId, hour }: Pick<Scene, 'city' | 'themeId' | 'hour'>) {
  const sun = sunAt(city, hour)
  return themeId === 'clay' ? { ...sun, altitude: Math.max(sun.altitude, 14) } : sun
}

/** 画面整体偏暗，界面应使用深色 */
export function isDarkScene(scene: Pick<Scene, 'city' | 'themeId' | 'hour'>): boolean {
  return scene.themeId === 'neon' || isDark(sunOf(scene).altitude)
}

interface Palette {
  facades: FacadeSet
  roofs: [string, string, string]
  ground: string
  green: string
  water: string
  road: string
  roadCase: string
  minorRoad: string
  roadGlow: number
  outline: number
  spill: [color: string, intensity: number] // 楼脚下漏到地面的灯光
}

function palette(scene: Scene): Palette {
  const { themeId } = scene
  if (themeId === 'neon')
    return {
      facades: 'neon',
      roofs: ['#171b33', '#20264a', '#12152a'],
      ground: '#0d0f1f',
      green: '#0f1a24',
      water: '#0a1230',
      road: '#ff9d5c',
      roadCase: '#1a1524',
      minorRoad: '#31417c',
      roadGlow: 0.9,
      outline: 0.35,
      spill: ['#6a4dff', 0.5],
    }
  const { altitude } = sunOf(scene)
  const night = 1 - dayness(altitude)
  if (themeId === 'clay')
    return {
      facades: 'clay',
      roofs: ['#ffffff', '#f6f4f0', '#fbfaf8'],
      ground: '#d9d6cf',
      green: '#c9cbc0',
      water: '#aebcc4',
      road: '#efede8',
      roadCase: '#c4c0b8',
      minorRoad: '#e8e5df',
      roadGlow: 0,
      outline: 0,
      spill: ['#ffffff', 0],
    }
  const dark = isDark(altitude)
  const dusk = clamp((1 - altitude) / 8) // 刚天黑为 0，完全入夜为 1
  return {
    facades: dark ? 'night' : 'day',
    // 夜里环境光调得很亮（见 lights），所以底色要事先压暗
    roofs: dark
      ? [mixColor('#5a5c66', '#262b38', dusk), mixColor('#686a74', '#303645', dusk), mixColor('#4d4f59', '#1e222d', dusk)]
      : ['#c3beb5', '#a7a6a3', '#d6d2ca'],
    ground: dark ? mixColor('#6a6870', '#23262f', dusk) : '#c9c5b9',
    green: dark ? mixColor('#4b5a4c', '#1a2624', dusk) : '#8fa07c',
    water: dark ? mixColor('#66759a', '#101c33', dusk) : '#6d93a8',
    road: mixColor('#f2eee4', '#f0b566', night),
    roadCase: mixColor('#aeaa9f', '#6b5236', night),
    minorRoad: mixColor('#e6e2d8', '#b98a52', night),
    roadGlow: night * 0.8,
    outline: 0,
    spill: ['#ffb066', dark ? 0.35 * night : 0],
  }
}

/** 按高度和随机数给每栋楼挑一种外墙 */
function facadePattern({ city }: Scene, set: FacadeSet): ExpressionSpecification {
  const height = heightExpression(city)
  const roll = randomById(3907)
  const local = city.material ?? 'plaster'
  const choose = (level: number): ExpressionSpecification => {
    const id = (kind: string) => facadeId(set, kind, level)
    // 依次按累积概率挑选
    const weighted = (...options: [kind: string, upTo: number][]): ExpressionSpecification =>
      [
        'case',
        ...options.slice(0, -1).flatMap(([kind, upTo]) => [['<', roll, upTo], id(kind)]),
        id(options[options.length - 1][0]),
      ] as unknown as ExpressionSpecification
    if (set === 'clay') return ['case', ['>', height, 0], id('plain'), id('plain')]
    if (set === 'neon')
      return [
        'case',
        ['>', height, 60],
        weighted(['cyan', 0.45], ['rose', 0.7], ['violet', 1]),
        weighted(['amber', 0.5], ['violet', 0.72], ['cyan', 0.88], ['rose', 1]),
      ]
    return [
      'case',
      ['>', height, 80],
      weighted(['glass', 0.42], ['tinted', 0.62], ['concrete', 0.78], ['plaster', 0.9], ['stone', 1]),
      ['>', height, 27],
      weighted([local, 0.35], ['plaster', 0.6], ['concrete', 0.78], ['glass', 0.9], ['stone', 1]),
      weighted([local, 0.5], ['plaster', 0.7], ['stone', 0.86], ['concrete', 1]),
    ]
  }
  // 16 级起瓦片每级细分一次，贴图随之换挡
  const steps = Array.from({ length: FACADE_LEVELS - 1 }, (_, i) => [16 + i, choose(i + 1)]).flat()
  return ['step', ['zoom'], choose(0), ...steps] as unknown as ExpressionSpecification
}

function lights(scene: Scene): LightsSpecification[] {
  const { themeId } = scene
  const neon = themeId === 'neon'
  const { azimuth, altitude } = sunOf(scene)
  const day = dayness(altitude)
  const cloud = scene.atmosphere?.cloud ?? 0
  const glow = goldenness(altitude) * day * (1 - cloud)
  if (themeId === 'clay')
    // 冷色环境光配暖色主光，背光面偏蓝灰，体块才分明
    return [
      { id: 'ambient', type: 'ambient', properties: { color: '#c9d8ec', intensity: 0.4 } },
      {
        id: 'sun',
        type: 'directional',
        properties: {
          color: '#ffeeda',
          intensity: 0.6,
          direction: [azimuth, 90 - altitude],
          'cast-shadows': true,
          'shadow-intensity': 0.9,
        },
      },
    ]
  // 贴图外墙不支持自发光，只有环境光够亮，亮着灯的窗户才显得亮
  if (isDarkScene(scene))
    return [
      { id: 'ambient', type: 'ambient', properties: { color: '#f2f0ff', intensity: neon ? 0.85 : 0.7 } },
      {
        id: 'sun',
        type: 'directional',
        properties: { color: neon ? '#b79cff' : '#a9bdf0', intensity: 0.2, direction: [azimuth, 45], 'cast-shadows': false },
      },
    ]
  return [
    {
      id: 'ambient',
      type: 'ambient',
      properties: {
        color: mixColor(mixColor('#6f86c4', '#ffffff', day), '#ffdcc8', glow * 0.6),
        intensity: mix(0.26, 0.52 + cloud * 0.16, day),
      },
    },
    {
      id: 'sun',
      type: 'directional',
      properties: {
        color: mixColor(mixColor('#8fa3d1', '#fff4e2', day), '#ffa15c', glow),
        intensity: mix(0.1, 0.62 * (1 - cloud * 0.65), day) + glow * 0.3,
        direction: [azimuth, Math.min(80, 90 - Math.max(0, altitude))],
        'cast-shadows': true,
        'shadow-intensity': 0.85 * (1 - cloud * 0.7),
      },
    },
  ]
}

function fog(scene: Scene): FogSpecification {
  if (scene.themeId === 'neon')
    return { range: [0.5, 8], color: '#3a1f5e', 'high-color': '#2a1645', 'space-color': '#0b0a1c', 'horizon-blend': 0.14, 'star-intensity': 0.1 }
  const { altitude } = sunOf(scene)
  const day = dayness(altitude)
  if (scene.themeId === 'clay') {
    const paper = '#eceae5'
    return { range: [1.5, 9], color: paper, 'high-color': paper, 'space-color': paper, 'horizon-blend': 0.08, 'star-intensity': 0 }
  }
  const { kind, cloud } = scene.atmosphere ?? { kind: 'clear', cloud: 0 }
  const glow = goldenness(altitude) * (1 - cloud * 0.8)
  return {
    range: kind === 'fog' ? [-0.8, 2.4] : kind === 'clear' ? [1.5, 11] : [0, 6],
    color: mixColor(mixColor('#1d2741', mixColor('#dce9f2', '#cdd2d6', cloud), day), '#f4b98f', glow * 0.8),
    'high-color': mixColor('#1f2f57', mixColor('#6fa8dc', '#aeb7bf', cloud), day),
    'space-color': mixColor('#0a1020', mixColor('#a5cdee', '#c2c9cf', cloud), day),
    'horizon-blend': mix(0.08, 0.16, glow),
    'star-intensity': (1 - day) * (1 - cloud) * 0.45,
  }
}

/** 某一时刻的光照与大气 */
export function environment(scene: Scene) {
  const { kind, strength } = scene.atmosphere ?? { kind: 'clear', strength: 0 }
  const rain: RainSpecification | null =
    kind === 'rain'
      ? {
          density: 0.25 + strength * 0.5,
          intensity: 0.4 + strength * 0.5,
          color: '#a8adbc',
          opacity: 0.6,
          vignette: 0.3,
          'vignette-color': '#4a4f57',
          'center-thinning': 0.3,
          direction: [0, 80],
          'droplet-size': [2.2, 16],
          'distortion-strength': 0.4,
        }
      : null
  const snow: SnowSpecification | null =
    kind === 'snow'
      ? {
          density: 0.3 + strength * 0.55,
          intensity: 0.4 + strength * 0.5,
          color: '#ffffff',
          opacity: 0.9,
          vignette: 0.25,
          'vignette-color': '#ffffff',
          'center-thinning': 0.3,
          direction: [0, 50],
          'flake-size': 0.7,
        }
      : null
  return { lights: lights(scene), fog: fog(scene), rain, snow }
}

const MAJOR = ['motorway', 'trunk', 'primary']
const MINOR = ['secondary', 'tertiary', 'street', 'street_limited']

function roadWidth(scale: number): ExpressionSpecification {
  const width = (base: number): ExpressionSpecification => [
    'match',
    ['get', 'class'],
    ['motorway', 'trunk'],
    base * 1.15 * scale,
    'primary',
    base * scale,
    ['secondary', 'tertiary'],
    base * 0.72 * scale,
    base * 0.46 * scale,
  ]
  return ['interpolate', ['exponential', 1.7], ['zoom'], 12, width(1.5), 18, width(30)]
}

// 地标模型来自叠加的 Mapbox Standard。它的地面排在 bottom 插槽之前，会被这里的底图盖住，只露出模型和树木
export function layers(scene: Scene): Layers {
  const p = palette(scene)
  const height = heightExpression(scene.city)
  const base: ExpressionSpecification = ['to-number', ['get', 'min_height'], 0]
  const streets = (layer: string) => ({ source: 'streets', 'source-layer': layer }) as const
  const isRoad: ExpressionSpecification = ['match', ['get', 'class'], [...MAJOR, ...MINOR], true, false]
  const isBuilding: ExpressionSpecification = [
    'all',
    ['==', ['get', 'extrude'], 'true'],
    ['!=', ['get', 'underground'], 'true'],
  ]
  const line = { 'line-cap': 'round', 'line-join': 'round' } as const
  return [
    { id: 'ground', type: 'background', slot: 'bottom', paint: { 'background-color': p.ground } },
    {
      id: 'green',
      type: 'fill',
      slot: 'bottom',
      ...streets('landuse'),
      filter: ['match', ['get', 'class'], ['park', 'grass', 'wood', 'scrub', 'pitch', 'cemetery'], true, false],
      paint: { 'fill-color': p.green },
    },
    { id: 'water', type: 'fill', slot: 'bottom', ...streets('water'), paint: { 'fill-color': p.water } },
    {
      id: 'road-case',
      type: 'line',
      slot: 'bottom',
      ...streets('road'),
      filter: isRoad,
      layout: line,
      paint: { 'line-color': p.roadCase, 'line-emissive-strength': p.roadGlow * 0.5, 'line-width': roadWidth(1.35) },
    },
    {
      id: 'road',
      type: 'line',
      slot: 'bottom',
      ...streets('road'),
      filter: isRoad,
      layout: line,
      paint: {
        'line-color': ['match', ['get', 'class'], MAJOR, p.road, p.minorRoad],
        'line-emissive-strength': p.roadGlow,
        'line-width': roadWidth(scene.themeId === 'neon' ? 0.4 : 1),
      },
    },
    {
      id: 'outline',
      type: 'line',
      slot: 'bottom',
      ...streets('building'),
      minzoom: 13,
      filter: isBuilding,
      paint: { 'line-color': '#5f7cff', 'line-emissive-strength': 1, 'line-width': 2, 'line-blur': 1.5, 'line-opacity': p.outline },
    },
    {
      id: 'buildings',
      type: 'fill-extrusion',
      slot: 'middle',
      ...streets('building'),
      minzoom: 13,
      filter: isBuilding,
      paint: {
        'fill-extrusion-pattern': facadePattern(scene, p.facades),
        'fill-extrusion-height': height,
        'fill-extrusion-base': base,
        'fill-extrusion-cast-shadows': true,
        'fill-extrusion-ambient-occlusion-intensity': 0.35,
        'fill-extrusion-flood-light-color': p.spill[0],
        'fill-extrusion-flood-light-intensity': p.spill[1],
        'fill-extrusion-flood-light-ground-radius': 14,
      },
    },
    {
      // 贴图会铺到楼顶上，用一层薄板盖住，也形成女儿墙
      id: 'roofs',
      type: 'fill-extrusion',
      slot: 'middle',
      ...streets('building'),
      minzoom: 13,
      filter: isBuilding,
      paint: {
        // 必须是表达式：颜色在固定值与表达式之间切换时，Mapbox 会在过渡帧报错
        'fill-extrusion-color': ['interpolate', ['linear'], randomById(2741), 0, p.roofs[0], 0.5, p.roofs[1], 1, p.roofs[2]],
        'fill-extrusion-height': ['+', height, 1.2],
        'fill-extrusion-base': height,
        'fill-extrusion-cast-shadows': false,
      },
    },
  ]
}

export const LANDMARKS = 'landmarks'

/** 叠加 Mapbox Standard，只取地标精模和树木 */
export function landmarkImport(scene: Scene) {
  return {
    id: LANDMARKS,
    url: 'mapbox://styles/mapbox/standard',
    config: {
      ...landmarkConfig(scene),
      show3dLandmarks: true,
      show3dTrees: true,
      show3dBuildings: false,
      show3dFacades: false,
      showPlaceLabels: false,
      showRoadLabels: false,
      showPointOfInterestLabels: false,
      showTransitLabels: false,
      showPedestrianRoads: false,
      showRoadsAndTransit: false,
      showAdminBoundaries: false,
      showLandmarkIcons: false,
      showLandmarkIconLabels: false,
    },
  }
}

export function landmarkConfig(scene: Scene) {
  return { theme: scene.themeId === 'clay' ? 'monochrome' : 'default', lightPreset: isDarkScene(scene) ? 'night' : 'day' }
}

export function buildStyle(scene: Scene): StyleSpecification {
  const env = environment(scene)
  return {
    version: 8,
    // 换风格时由画面溶解过渡，属性本身立即生效
    transition: { duration: 0, delay: 0 },
    sources: {
      streets: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' },
      dem: { type: 'raster-dem', url: 'mapbox://mapbox.mapbox-terrain-dem-v1', tileSize: 512, maxzoom: 14 },
    },
    lights: env.lights,
    fog: env.fog,
    layers: layers(scene),
  }
}
