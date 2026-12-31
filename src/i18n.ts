import { createContext, useContext } from 'react'
import type { City } from './data/cities'

export type Lang = 'zh' | 'en'

const zh = {
  title: '城市长卷',
  switchTo: 'EN',
  switchLabel: 'Switch to English',
  tools: '工具',
  cities: '城市',
  info: '资料',
  orbit: '环绕',
  tour: '巡游',
  tourHint: (seconds: number) => `每 ${seconds} 秒换一座城市`,
  frame: '装裱',
  handscroll: '长卷',
  handscrollHint: '把这座城市展开成一幅横向长卷',
  handscrollLabel: (city: string) => `${city}长卷，自右向左展开，可拖动，也可按左右方向键`,
  rollUp: '收卷',
  unrollSlowly: '缓缓展开',
  listen: '听城',
  listenHint: '画卷展开时，每栋冒出头的高楼拨响一根琴弦，楼越高音越高；用手拖也会响',
  tunings: { zheng: '。正调', ruibin: '。蕤宾调', manjiao: '。慢角调', qingshang: '。清商调', mangong: '。慢宫调' },
  listenSilent: '楼群隐去时没有琴声',
  pair: '合卷',
  pairHint: '再选一座城市，用远山和云雾把两座城连成一卷',
  both: (a: string, b: string) => `${a}与${b}`,
  apart: (km: string) => `两地相去${km}公里`,
  sound: '声音',
  volume: '音量',
  soundHint: '雨声、江水和风声，随天气变化',
  saveScroll: '存为长图',
  scrollPosition: '画卷位置',
  land: '见山',
  landHint: '隐去楼群，只看山川江河',
  landLabel: '楼群隐去多少',
  buildingsShown: '楼群',
  landShown: '山川',
  switchCity: '切换城市，快捷键 /',
  painting: (city: string) => `${city}的三维国画，可拖动旋转`,
  drawing: (city: string) => `正在画${city}`,
  skip: '跳过',
  loadFailed: (city: string) => `${city}的地图数据没有加载成功，请检查网络`,
  retry: '重试',
  reload: '刷新',
  unsupported: '这台设备的浏览器打不开三维画面，请换新版 Chrome、Edge 或 Safari 试试',
  contextLost: '显卡中断了画面，请刷新页面',
  crashed: '页面出错了',
  reopen: '重新打开',
  estimatedShare: (percent: number) => `${percent}% 的楼高为估算`,
  terrain: '地形',

  controls: '画法与天时',
  style: '风格',
  styles: { qinglu: '青绿', ink: '水墨', dunhuang: '敦煌', porcelain: '青花', lacquer: '漆金' },
  sky: '天气',
  skies: { live: '实况', clear: '晴', rain: '雨', snow: '雪', fog: '雾' },
  skyHint: (city: string) => `${city}现在的天气`,
  season: '季节',
  seasons: { live: '当季', spring: '春', summer: '夏', autumn: '秋', winter: '冬' },
  seasonHint: (city: string) => `${city}现在的季节`,
  festival: '节庆',
  shows: { fireworks: '烟花', lanterns: '天灯' },
  showHints: { fireworks: '除夕到初三、元旦前后自动放', lanterns: '元宵节自动放' },
  // 从春分数起
  terms: '春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至 小寒 大寒 立春 雨水 惊蛰'.split(' '),
  termNow: (term: string) => `${term}时节`,
  termSince: (term: string, days: string) => (days ? `${term}后${days}日` : `${term}日`),
  moment: '时刻',
  moments: { live: '此刻', dawn: '清晨', noon: '正午', dusk: '黄昏', night: '夜晚' },
  momentHint: (city: string) => `${city}现在的时间`,
  localTime: '当地时间',

  searchPlaceholder: '搜索任意城市',
  searchLabel: '搜索城市',
  searching: '正在搜索',
  notFound: '没有找到这座城市，换个写法试试',
  searchFailed: '搜索失败，请检查网络后重试',
  searchCredit: '搜索结果来自 © OpenStreetMap，建筑数据未经核对',
  searchHint: '按回车在 OpenStreetMap 中搜索',

  cityInfo: '城市资料',
  closeInfo: '收起资料',
  imageAlt: (city: string) => `${city}的维基百科配图`,
  loading: '读取中',
  failed: '获取失败',
  weather: '天气',
  wind: '风速',
  elevation: '海拔',
  buildings: '画出的建筑',
  buildingCount: (drawn: number, all: number) => (drawn < all ? `${drawn} 栋，共 ${all}` : `${all} 栋`),
  noData: '没有数据',
  tallest: '最高',
  estimated: '高度为估算',
  coordinates: '坐标',
  articleLoading: '正在读取简介',
  articleFailed: '简介暂时读取不到，不影响看画。',
  articleMissing: '维基百科没有这座城市的中文简介。',
  article: '简介',
  wikipedia: '维基百科',
  photo: '图片',
  licenses: '软件和字体许可',
  unverified: '这座城市由搜索得到，建筑数据未经核对。',

  framing: '正在装裱',
  frameLabel: '装裱成画',
  frameFailed: '生成失败',
  format: '版式',
  formats: { scroll: '立轴', album: '册页', fan: '团扇' },
  posterAlt: (city: string, format: string) => `${city}海报预览，${format}`,
  pixels: (w: number, h: number) => `PNG，${w} × ${h} 像素`,
  japanNotice: '日本地图数据的印刷品仅限教育或私人用途',
  download: '下载',
  close: '关闭',

  check: '性能检测',
  checkHint: '看看这台设备跑得顺不顺',
  checking: (seconds: number) => `画面正在转动，还要 ${seconds} 秒，先不要操作`,
  verdicts: { smooth: '很流畅', fine: '够用，偶尔会慢一点', slow: '偏慢。关掉其他占用显卡的程序，或把窗口缩小再试' },
  frameRate: '平均',
  slowest: '最慢时',
  perSecond: (frames: number) => `每秒 ${frames} 帧`,
  loadTime: '画出这座城市',
  seconds: (n: number) => `${n.toFixed(1)} 秒`,
  clarity: '清晰度',
  canvas: '画面像素',
  graphics: '显卡',
  checkAgain: '再测一次',
  copyResult: '复制结果',
  copied: '已复制',
  copyFailed: '没能复制，请截图',
}

const en: typeof zh = {
  title: 'City Scrolls',
  switchTo: '中文',
  switchLabel: '切换到中文',
  tools: 'Tools',
  cities: 'Cities',
  info: 'About',
  orbit: 'Orbit',
  tour: 'Tour',
  tourHint: (seconds) => `A new city every ${seconds} seconds`,
  frame: 'Frame',
  handscroll: 'Scroll',
  handscrollHint: 'Unroll this city as one long horizontal painting',
  handscrollLabel: (city) => `Handscroll of ${city}. It unrolls from right to left; drag it or use the arrow keys`,
  rollUp: 'Roll up',
  unrollSlowly: 'Unroll',
  listen: 'Listen',
  listenHint: 'As the scroll unrolls, each tower that stands out plucks a guqin string. Taller towers sound higher. Dragging plays them too',
  tunings: { zheng: '. Zheng tuning', ruibin: '. Ruibin tuning', manjiao: '. Manjiao tuning', qingshang: '. Qingshang tuning', mangong: '. Mangong tuning' },
  listenSilent: 'There is no music while the buildings are hidden',
  pair: 'Join',
  pairHint: 'Pick a second city and join the two in one scroll, with hills and mist between them',
  both: (a, b) => `${a} and ${b}`,
  apart: (km) => `${km} km apart`,
  sound: 'Sound',
  volume: 'Volume',
  soundHint: 'Rain, river and wind, following the weather',
  saveScroll: 'Save image',
  scrollPosition: 'Position in the scroll',
  land: 'Land',
  landHint: 'Let the buildings sink away and see only hills and water',
  landLabel: 'How far the buildings have sunk away',
  buildingsShown: 'City',
  landShown: 'Land',
  switchCity: 'Change city (press /)',
  painting: (city) => `${city} as a three-dimensional Chinese painting. Drag to rotate`,
  drawing: (city) => `Painting ${city}`,
  skip: 'Skip',
  loadFailed: (city) => `Map data for ${city} didn’t load. Check your connection`,
  retry: 'Retry',
  reload: 'Reload',
  unsupported: 'This browser can’t show 3D graphics. Try a recent version of Chrome, Edge or Safari',
  contextLost: 'The graphics card stopped responding. Reload the page',
  crashed: 'Something went wrong',
  reopen: 'Reload',
  estimatedShare: (percent) => `${percent}% of building heights are estimated`,
  terrain: 'Elevation',

  controls: 'Style and conditions',
  style: 'Style',
  styles: { qinglu: 'Blue-Green', ink: 'Ink Wash', dunhuang: 'Dunhuang', porcelain: 'Porcelain', lacquer: 'Lacquer' },
  sky: 'Weather',
  skies: { live: 'Live', clear: 'Clear', rain: 'Rain', snow: 'Snow', fog: 'Fog' },
  skyHint: (city) => `Current weather in ${city}`,
  season: 'Season',
  seasons: { live: 'Current', spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' },
  seasonHint: (city) => `The season in ${city} now`,
  festival: 'Festivals',
  shows: { fireworks: 'Fireworks', lanterns: 'Lanterns' },
  showHints: { fireworks: 'On by themselves at Lunar New Year and New Year', lanterns: 'On by themselves at the Lantern Festival' },
  terms: [
    'Spring Equinox', 'Clear and Bright', 'Grain Rain', 'Start of Summer', 'Lesser Fullness', 'Grain in Ear',
    'Summer Solstice', 'Lesser Heat', 'Greater Heat', 'Start of Autumn', 'End of Heat', 'White Dew',
    'Autumn Equinox', 'Cold Dew', 'Frost’s Descent', 'Start of Winter', 'Lesser Snow', 'Greater Snow',
    'Winter Solstice', 'Lesser Cold', 'Greater Cold', 'Start of Spring', 'Rain Water', 'Waking of Insects',
  ],
  termNow: (term) => term,
  termSince: (term, days) => (days ? `${days} ${days === '1' ? 'day' : 'days'} after ${term}` : term),
  moment: 'Time of day',
  moments: { live: 'Now', dawn: 'Dawn', noon: 'Noon', dusk: 'Dusk', night: 'Night' },
  momentHint: (city) => `Current time in ${city}`,
  localTime: 'Local time',

  searchPlaceholder: 'Search any city',
  searchLabel: 'Search for a city',
  searching: 'Searching',
  notFound: 'No match. Try another spelling',
  searchFailed: 'Search failed. Check your connection and try again',
  searchCredit: 'Results © OpenStreetMap. Building data not checked',
  searchHint: 'Press Enter to search OpenStreetMap',

  cityInfo: 'About this city',
  closeInfo: 'Close',
  imageAlt: (city) => `Wikipedia image of ${city}`,
  loading: 'Loading',
  failed: 'Unavailable',
  weather: 'Weather',
  wind: 'Wind',
  elevation: 'Elevation',
  buildings: 'Buildings drawn',
  buildingCount: (drawn, all) => (drawn < all ? `${drawn.toLocaleString('en')} of ${all.toLocaleString('en')}` : all.toLocaleString('en')),
  noData: 'No data',
  tallest: 'Tallest',
  estimated: 'Heights estimated',
  coordinates: 'Coordinates',
  articleLoading: 'Loading summary',
  articleFailed: 'The summary isn’t available right now.',
  articleMissing: 'Wikipedia has no English summary for this city.',
  article: 'summary',
  wikipedia: 'Wikipedia',
  photo: 'Photo',
  licenses: 'Software and font licenses',
  unverified: 'This city came from search. Its building data has not been checked.',

  framing: 'Framing',
  frameLabel: 'Frame the painting',
  frameFailed: 'Couldn’t create the image',
  format: 'Format',
  formats: { scroll: 'Hanging scroll', album: 'Album leaf', fan: 'Round fan' },
  posterAlt: (city, format) => `Preview of the ${city} poster, ${format.toLowerCase()}`,
  pixels: (w, h) => `PNG, ${w} × ${h} pixels`,
  japanNotice: 'Prints of Japanese map data are for educational or private use only',
  download: 'Download',
  close: 'Close',

  check: 'Performance check',
  checkHint: 'See how well this device copes',
  checking: (seconds) => `The view is turning. Leave it alone for ${seconds} more ${seconds === 1 ? 'second' : 'seconds'}`,
  verdicts: { smooth: 'Smooth', fine: 'Good enough, with the odd slow moment', slow: 'Slow. Close other programs that use the graphics card, or try a smaller window' },
  frameRate: 'Average',
  slowest: 'Slowest moments',
  perSecond: (frames) => `${frames} fps`,
  loadTime: 'Time to paint this city',
  seconds: (n) => `${n.toFixed(1)} s`,
  clarity: 'Sharpness',
  canvas: 'Pixels drawn',
  graphics: 'Graphics card',
  checkAgain: 'Check again',
  copyResult: 'Copy result',
  copied: 'Copied',
  copyFailed: 'Couldn’t copy. Take a screenshot instead',
}

export type Text = typeof zh
export const TEXT: Record<Lang, Text> = { zh, en }

const KEY = 'language'
export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'zh' || saved === 'en') return saved
  } catch {
    // 浏览器禁止存储时，每次都按系统语言
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}
export function rememberLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // 存不了就只在这次有效
  }
}

export const LangContext = createContext<Lang>('zh')
export function useText() {
  const lang = useContext(LangContext)
  return { lang, t: TEXT[lang] }
}

export const cityName = (city: City, lang: Lang) => (lang === 'en' && city.latin) || city.name

const regions = { zh: new Intl.DisplayNames('zh-CN', { type: 'region', style: 'short' }), en: new Intl.DisplayNames('en', { type: 'region', style: 'short' }) }
export const countryName = (code: string, lang: Lang) => 
  code === 'AE' && lang === 'zh' ? '阿联酋' : /^[A-Z]{2}$/.test(code) ? (regions[lang].of(code) ?? '') : ''

export function formatCoords([lng, lat]: City['center'], lang: Lang) {
  const [x, y] = [Math.abs(lng).toFixed(2), Math.abs(lat).toFixed(2)]
  return lang === 'zh'
    ? `${lng < 0 ? '西经' : '东经'}${x}° ${lat < 0 ? '南纬' : '北纬'}${y}°`
    : `${y}°${lat < 0 ? 'S' : 'N'} ${x}°${lng < 0 ? 'W' : 'E'}`
}

const WEATHER: Record<number, [zh: string, en: string]> = {
  0: ['晴', 'Clear'], 1: ['大致晴朗', 'Mostly clear'], 2: ['局部多云', 'Partly cloudy'], 3: ['阴', 'Overcast'],
  45: ['雾', 'Fog'], 48: ['雾凇', 'Rime fog'],
  51: ['小毛毛雨', 'Light drizzle'], 53: ['毛毛雨', 'Drizzle'], 55: ['大毛毛雨', 'Heavy drizzle'], 56: ['冻毛毛雨', 'Freezing drizzle'], 57: ['冻毛毛雨', 'Freezing drizzle'],
  61: ['小雨', 'Light rain'], 63: ['中雨', 'Rain'], 65: ['大雨', 'Heavy rain'], 66: ['冻雨', 'Freezing rain'], 67: ['冻雨', 'Freezing rain'],
  71: ['小雪', 'Light snow'], 73: ['中雪', 'Snow'], 75: ['大雪', 'Heavy snow'], 77: ['米雪', 'Snow grains'],
  80: ['小阵雨', 'Light showers'], 81: ['阵雨', 'Showers'], 82: ['强阵雨', 'Heavy showers'], 85: ['小阵雪', 'Light snow showers'], 86: ['大阵雪', 'Heavy snow showers'],
  95: ['雷暴', 'Thunderstorm'], 96: ['雷暴伴冰雹', 'Thunderstorm with hail'], 99: ['强雷暴伴冰雹', 'Severe thunderstorm with hail'],
}
export const weatherName = (code: number, lang: Lang) => WEATHER[code]?.[lang === 'zh' ? 0 : 1] ?? (lang === 'zh' ? '未知天气' : 'Unknown')
