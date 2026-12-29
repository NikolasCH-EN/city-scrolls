import type { Map as MapboxMap } from 'mapbox-gl'

// 外墙贴图：Mapbox 只有地标附近的楼带窗户，这里为所有建筑生成窗格纹理。
// 图片在地图第一次用到时才绘制，见 provideFacades。
export type FacadeSet = 'clay' | 'day' | 'night' | 'neon'

interface Facade {
  wall: string
  windows: string[]
  size: [width: number, height: number] // 窗户占一格的比例
  lit?: { colors: string[]; chance: number; wholeFloor?: number } // wholeFloor：整层亮灯的概率，办公楼用
}

const WARM = ['#ffdca6', '#ffecca', '#ffc978', '#fff4e0']
const DARK_WINDOW = ['#141a25', '#181e2a']

const SETS: Record<FacadeSet, Record<string, Facade>> = {
  clay: {
    plain: { wall: '#fbfaf7', windows: ['#d9d5cd', '#dfdcd5'], size: [0.5, 0.56] },
  },
  day: {
    glass: { wall: '#b3bfc5', windows: ['#7b919d', '#889da8', '#96a9b2', '#6f8693'], size: [0.88, 0.78] },
    tinted: { wall: '#6c7780', windows: ['#4b5a66', '#566672', '#61727e'], size: [0.88, 0.7] },
    plaster: { wall: '#e4dfd5', windows: ['#8b959b', '#98a1a6', '#7d888f'], size: [0.5, 0.52] },
    stone: { wall: '#cfc6b5', windows: ['#7d8488', '#8a9092'], size: [0.42, 0.62] },
    brick: { wall: '#9e8172', windows: ['#5c6369', '#697176'], size: [0.38, 0.56] },
    concrete: { wall: '#bdbdb9', windows: ['#757f86', '#828c92'], size: [0.7, 0.46] },
  },
  night: {
    glass: { wall: '#1c2633', windows: DARK_WINDOW, size: [0.88, 0.78], lit: { colors: ['#ffe7c2', '#e6eeff', '#fff1da'], chance: 0.2, wholeFloor: 0.28 } },
    tinted: { wall: '#171c25', windows: DARK_WINDOW, size: [0.88, 0.7], lit: { colors: ['#ffe7c2', '#dfe9ff'], chance: 0.15, wholeFloor: 0.22 } },
    plaster: { wall: '#2d2f36', windows: DARK_WINDOW, size: [0.5, 0.52], lit: { colors: WARM, chance: 0.4 } },
    stone: { wall: '#2b2a2d', windows: DARK_WINDOW, size: [0.42, 0.62], lit: { colors: WARM, chance: 0.42 } },
    brick: { wall: '#2b2322', windows: DARK_WINDOW, size: [0.38, 0.56], lit: { colors: WARM, chance: 0.42 } },
    concrete: { wall: '#282b31', windows: DARK_WINDOW, size: [0.7, 0.46], lit: { colors: WARM, chance: 0.35 } },
  },
  neon: {
    cyan: { wall: '#0b1426', windows: ['#0e1a30'], size: [0.88, 0.7], lit: { colors: ['#3fe0ee', '#1fb4d8', '#a5f6ff'], chance: 0.3, wholeFloor: 0.25 } },
    rose: { wall: '#170d22', windows: ['#1e1230'], size: [0.8, 0.6], lit: { colors: ['#ff4f9a', '#d6317f', '#ffa3cb'], chance: 0.32, wholeFloor: 0.18 } },
    amber: { wall: '#17120f', windows: ['#1f1815'], size: [0.5, 0.52], lit: { colors: ['#ffb454', '#ffd08a', '#ff8f45'], chance: 0.38 } },
    violet: { wall: '#11102a', windows: ['#181637'], size: [0.7, 0.5], lit: { colors: ['#8a7bff', '#5f6dff', '#c4bcff'], chance: 0.34 } },
  },
}

const SIZE = 256
// 贴图尺寸按屏幕像素算，每放大一级实际尺寸就减半，所以各级用不同的像素密度抵消，让楼层高度大致不变
const LEVELS = [
  { floors: 10, pixelRatio: 8 }, // 16 级以下离得远，窗户画大一些才看得清
  { floors: 16, pixelRatio: 4 },
  { floors: 16, pixelRatio: 2 },
]
export const FACADE_LEVELS = LEVELS.length

export const facadeId = (set: FacadeSet, kind: string, level: number) => `facade/${set}/${kind}/${level}`

/** 固定种子的随机数，保证每次生成的图案一样 */
function seeded(seed: string) {
  let state = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

function draw({ wall, windows, size, lit }: Facade, floors: number, random: () => number): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  const cell = SIZE / floors
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, SIZE, SIZE)
  for (let floor = 0; floor < floors; floor++) {
    const chance = lit?.wholeFloor && random() < lit.wholeFloor ? 0.8 : (lit?.chance ?? 0)
    for (let bay = 0; bay < floors; bay++) {
      ctx.fillStyle = lit && random() < chance ? pick(lit.colors) : pick(windows)
      ctx.fillRect(
        (bay + (1 - size[0]) / 2) * cell,
        (floor + (1 - size[1]) / 2) * cell,
        size[0] * cell,
        size[1] * cell,
      )
    }
  }
  return ctx.getImageData(0, 0, SIZE, SIZE)
}

export function provideFacades(map: MapboxMap) {
  map.on('styleimagemissing', ({ id }: { id: string }) => {
    const [prefix, set, kind, level] = id.split('/')
    const facade = prefix === 'facade' ? SETS[set as FacadeSet]?.[kind] : undefined
    if (!facade || map.hasImage(id)) return
    const { floors, pixelRatio } = LEVELS[Number(level)]
    map.addImage(id, draw(facade, floors, seeded(id)), { pixelRatio })
  })
}
