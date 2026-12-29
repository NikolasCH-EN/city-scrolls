export interface City {
  name: string
  latin?: string // 海报副标题用
  country: string
  region?: string // 搜索结果用来区分同名城市
  aliases?: string[] // 搜索时视为同一座城市的其他叫法
  center: [lng: number, lat: number] // WGS84
  bearing: number
  tz: string // IANA 时区名
  infillFloors: [min: number, max: number] // 缺高度数据的普通楼，估算用的层数区间
  wiki: string // 中文维基百科条目名
  material?: 'brick' | 'stone' // 当地普通楼房的典型外墙，默认浅色涂料
  terrain?: boolean // 地形起伏明显的城市才加载，节省请求
  experimental?: boolean // 搜索得到、未经人工核对的城市
}

// 曼哈顿、上海、重庆的层数区间按 OSM 抽样核定，其余为经验值
export const DEFAULT_INFILL: City['infillFloors'] = [3, 8]

export const CITIES: City[] = [
  { name: '曼哈顿', latin: 'Manhattan', country: '美国', center: [-73.9819, 40.7527], bearing: 29, tz: 'America/New_York', infillFloors: [4, 16], wiki: '曼哈顿', aliases: ['纽约', '纽约市', 'New York', 'NYC'], material: 'brick' },
  { name: '上海', latin: 'Shanghai', country: '中国', center: [121.5055, 31.2385], bearing: -30, tz: 'Asia/Shanghai', infillFloors: [3, 7], wiki: '上海市' },
  { name: '重庆', latin: 'Chongqing', country: '中国', center: [106.5775, 29.557], bearing: 20, tz: 'Asia/Shanghai', infillFloors: [4, 12], wiki: '重庆市', terrain: true },
  { name: '北京', latin: 'Beijing', country: '中国', center: [116.461, 39.91], bearing: -20, tz: 'Asia/Shanghai', infillFloors: [3, 7], wiki: '北京市' },
  { name: '广州', latin: 'Guangzhou', country: '中国', center: [113.3245, 23.117], bearing: 0, tz: 'Asia/Shanghai', infillFloors: [3, 8], wiki: '广州市' },
  { name: '深圳', latin: 'Shenzhen', country: '中国', center: [114.057, 22.539], bearing: 0, tz: 'Asia/Shanghai', infillFloors: [4, 8], wiki: '深圳市' },
  { name: '香港', latin: 'Hong Kong', country: '中国', center: [114.16, 22.2825], bearing: 170, tz: 'Asia/Hong_Kong', infillFloors: [5, 12], wiki: '香港', terrain: true },
  { name: '东京', latin: 'Tokyo', country: '日本', center: [139.764, 35.68], bearing: -20, tz: 'Asia/Tokyo', infillFloors: [2, 6], wiki: '東京都' },
  { name: '京都', latin: 'Kyoto', country: '日本', center: [135.7595, 34.9925], bearing: 0, tz: 'Asia/Tokyo', infillFloors: [2, 5], wiki: '京都市' },
  { name: '新加坡', latin: 'Singapore', country: '新加坡', center: [103.853, 1.283], bearing: -45, tz: 'Asia/Singapore', infillFloors: [2, 5], wiki: '新加坡' },
  { name: '吉隆坡', latin: 'Kuala Lumpur', country: '马来西亚', center: [101.712, 3.157], bearing: 15, tz: 'Asia/Kuala_Lumpur', infillFloors: [2, 5], wiki: '吉隆坡' },
  { name: '迪拜', latin: 'Dubai', country: '阿联酋', center: [55.2744, 25.196], bearing: 35, tz: 'Asia/Dubai', infillFloors: [2, 5], wiki: '迪拜' },
  { name: '伦敦', latin: 'London', country: '英国', center: [-0.083, 51.5135], bearing: -15, tz: 'Europe/London', infillFloors: [3, 6], wiki: '伦敦', material: 'brick' },
  { name: '巴黎', latin: 'Paris', country: '法国', center: [2.2945, 48.8584], bearing: 135, tz: 'Europe/Paris', infillFloors: [4, 7], wiki: '巴黎', material: 'stone' },
  { name: '芝加哥', latin: 'Chicago', country: '美国', center: [-87.629, 41.882], bearing: -60, tz: 'America/Chicago', infillFloors: [3, 6], wiki: '芝加哥', material: 'brick' },
  { name: '旧金山', latin: 'San Francisco', country: '美国', center: [-122.4, 37.793], bearing: -130, tz: 'America/Los_Angeles', infillFloors: [2, 4], wiki: '旧金山', terrain: true },
  { name: '多伦多', latin: 'Toronto', country: '加拿大', center: [-79.383, 43.645], bearing: -17, tz: 'America/Toronto', infillFloors: [2, 5], wiki: '多伦多', material: 'brick' },
  { name: '悉尼', latin: 'Sydney', country: '澳大利亚', center: [151.209, -33.862], bearing: 180, tz: 'Australia/Sydney', infillFloors: [2, 5], wiki: '悉尼' },
]

export function formatCoords([lng, lat]: City['center']) {
  return `${Math.abs(lat).toFixed(4)}°${lat < 0 ? 'S' : 'N'}  ${Math.abs(lng).toFixed(4)}°${lng < 0 ? 'W' : 'E'}`
}
