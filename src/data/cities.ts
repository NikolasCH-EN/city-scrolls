import type { Tuning } from '../sound/tuning'
type LngLat = [lng: number, lat: number] // WGS84

export interface City {
  name: string
  latin?: string // 英文名，也用作英文维基百科条目名
  country: string // 两位国家代码
  region?: string // 搜索结果用来区分同名城市
  aliases?: string[] // 搜索时视为同一座城市的其他叫法
  center: LngLat
  look: number // 正午和夜晚取景时镜头朝向，正北为 0，顺时针
  zoom?: number // 取景距离的倍数，小于 1 更近
  seal?: string // 印章上的别称，没有就用城市名
  tz: string // IANA 时区名
  tuning?: Tuning // 听城时琴怎么调弦
  floors: [min: number, max: number] // 缺高度数据的普通楼，估算用的层数区间
  wiki: string // 中文维基百科条目名
  accent?: [...LngLat, radius: number] // 用朱砂点出来的地标，半径单位米
  palace?: [...LngLat, halfWidth: number, halfHeight: number] // 宫殿、寺院：这个范围内一律画成红墙瓦顶
  home?: boolean // 画的是某个地址一带，中心那栋楼染成朱红；坐标不能写得太细
  experimental?: boolean // 搜索得到、未经人工核对的城市
}

// 曼哈顿、上海、重庆的层数区间按 OSM 抽样核定，其余为经验值
export const DEFAULT_FLOORS: City['floors'] = [3, 8]

export const CITIES: City[] = [
  { name: '重庆', latin: 'Chongqing', country: 'CN', center: [106.578, 29.5625], look: 140, seal: '巴渝', tz: 'Asia/Shanghai', tuning: 'ruibin', floors: [4, 12], wiki: '重庆市' },
  { name: '上海', latin: 'Shanghai', country: 'CN', center: [121.4995, 31.2385], look: 95, seal: '申城', tz: 'Asia/Shanghai', tuning: 'manjiao', floors: [3, 7], wiki: '上海市', accent: [121.4952, 31.2418, 90] },
  { name: '北京', latin: 'Beijing', country: 'CN', center: [116.3908, 39.9155], look: 352, zoom: 0.5, seal: '燕京', tz: 'Asia/Shanghai', tuning: 'zheng', floors: [2, 6], wiki: '北京市', palace: [116.3908, 39.9163, 395, 500] },
  { name: '广州', latin: 'Guangzhou', country: 'CN', center: [113.3225, 23.113], look: 20, seal: '羊城', tz: 'Asia/Shanghai', tuning: 'manjiao', floors: [3, 8], wiki: '广州市', accent: [113.3192, 23.1091, 60] },
  { name: '深圳', latin: 'Shenzhen', country: 'CN', center: [114.057, 22.539], look: 200, seal: '鹏城', tz: 'Asia/Shanghai', tuning: 'mangong', floors: [4, 8], wiki: '深圳市', accent: [114.0505, 22.5363, 70] },
  { name: '香港', latin: 'Hong Kong', country: 'CN', center: [114.166, 22.288], look: 195, seal: '香江', tz: 'Asia/Hong_Kong', tuning: 'manjiao', floors: [5, 12], wiki: '香港', accent: [114.1592, 22.2853, 45] },
  { name: '东京', latin: 'Tokyo', country: 'JP', center: [139.752, 35.668], look: 30, seal: '江户', tz: 'Asia/Tokyo', tuning: 'mangong', floors: [2, 6], wiki: '東京都' },
  { name: '京都', latin: 'Kyoto', country: 'JP', center: [135.779, 34.997], look: 80, zoom: 0.75, seal: '平安', tz: 'Asia/Tokyo', tuning: 'qingshang', floors: [2, 3], wiki: '京都市', palace: [135.785, 34.9949, 130, 130] },
  { name: '曼哈顿', latin: 'Manhattan', country: 'US', center: [-73.9855, 40.746], look: 25, seal: '纽约', tz: 'America/New_York', tuning: 'mangong', floors: [4, 16], wiki: '曼哈顿', aliases: ['纽约', '纽约市', 'New York', 'NYC'], accent: [-73.9857, 40.7484, 55] },
  { name: '新加坡', latin: 'Singapore', country: 'SG', center: [103.856, 1.285], look: 315, seal: '狮城', tz: 'Asia/Singapore', tuning: 'manjiao', floors: [2, 5], wiki: '新加坡', accent: [103.8607, 1.2834, 150] },
  { name: '吉隆坡', latin: 'Kuala Lumpur', country: 'MY', center: [101.71, 3.156], look: 15, tz: 'Asia/Kuala_Lumpur', tuning: 'zheng', floors: [2, 5], wiki: '吉隆坡', accent: [101.7118, 3.1579, 75] },
  { name: '迪拜', latin: 'Dubai', country: 'AE', center: [55.2744, 25.196], look: 35, tz: 'Asia/Dubai', tuning: 'qingshang', floors: [2, 5], wiki: '迪拜', accent: [55.2743, 25.1971, 75] },
  { name: '伦敦', latin: 'London', country: 'GB', center: [-0.104, 51.5075], look: 60, seal: '雾都', tz: 'Europe/London', tuning: 'qingshang', floors: [3, 6], wiki: '伦敦', accent: [-0.0754, 51.5055, 160] },
  { name: '巴黎', latin: 'Paris', country: 'FR', center: [2.299, 48.8575], look: 60, zoom: 0.8, seal: '花都', tz: 'Europe/Paris', tuning: 'manjiao', floors: [4, 7], wiki: '巴黎' },
  { name: '芝加哥', latin: 'Chicago', country: 'US', center: [-87.625, 41.883], look: 250, seal: '风城', tz: 'America/Chicago', tuning: 'ruibin', floors: [3, 6], wiki: '芝加哥', accent: [-87.6359, 41.8789, 60] },
  { name: '旧金山', latin: 'San Francisco', country: 'US', center: [-122.402, 37.795], look: 230, seal: '金山', tz: 'America/Los_Angeles', tuning: 'ruibin', floors: [2, 4], wiki: '旧金山', accent: [-122.4027, 37.7952, 35] },
  { name: '多伦多', latin: 'Toronto', country: 'CA', center: [-79.383, 43.643], look: 340, tz: 'America/Toronto', tuning: 'zheng', floors: [2, 5], wiki: '多伦多', accent: [-79.3871, 43.6426, 50] },
  { name: '悉尼', latin: 'Sydney', country: 'AU', center: [151.2125, -33.8565], look: 205, zoom: 0.6, seal: '雪梨', tz: 'Australia/Sydney', tuning: 'mangong', floors: [2, 5], wiki: '悉尼' },
]

/** 以汉字开头 */
export const isHan = (text: string) => /^\p{Script=Han}/u.test(text)
/** 印章用字，最多四个字；没有中文名的城市盖“长卷” */
export const sealOf = ({ seal, name }: City) => seal ?? (!isHan(name) ? '长卷' : name.length > 4 ? name.slice(0, 2) : name)
