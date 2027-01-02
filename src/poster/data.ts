import type { Weather } from '../api/weather'
import { sealOf, type City } from '../data/cities'
import { cityName, countryName, formatCoords, TEXT, weatherName, type Lang } from '../i18n'
import { formatHour, lunarDate, period, toDate } from '../scene/sun'
import { termOf, type Season } from '../scene/season'
import { contrast } from '../scene/look'
import { RED, type Style } from '../scene/styles'
import type { Signet } from './signet'
import { hanDigits, hanNumber, hanTemperature } from './han'

export interface PosterData {
  title: string // 画上的大字，两种语言都用中文名
  place: string // 当前语言的城市名
  subtitle: string
  english: boolean
  seals: [city: string, style: string]
  /** 同一条题记的两种写法：中文竖排时数字要写成汉字 */
  when: Written
  coords: Written
  term: Written | null // 节气；画的不是当季时不写
  weather: Written | null
  style: Written
  signet?: Signet // 自己的私章
  home?: string // 自己家楼顶上的小签，不标出来就没有
  credits: string[]
  japanese: boolean
  /** 双城合璧时：这座城的名字、另一座城、两地的距离 */
  pair?: { own: string; other: PosterData; apart: Written }
  colors: Record<'paper' | 'ink' | 'silk', string> & {
    onPicture: Style['accent'] // 盖在画上的印章，随天色调整过
    onPaper: Style['accent'] // 盖在白纸上的印章
  }
}
export interface Written {
  vertical: string
  horizontal: string
}

interface Source {
  lang: Lang
  city: City
  hour: number
  season: Season
  weather: Weather | null
  style: Style
  live: boolean // 画面用了实况天气
  stars: boolean // 画面上看得见星
  estimated: number
  colors: Record<'--paper' | '--ink' | '--accent' | '--on-accent', string>
}

export function posterData({ lang, city, hour, season, weather: w, live, stars, style, estimated, colors }: Source): PosterData {
  const t = TEXT[lang]
  const zh = lang === 'zh'
  const same = (text: string): Written => ({ vertical: text, horizontal: text })
  const date = toDate(city.tz, hour)
  const time = formatHour(hour)
  const lunar = lunarDate(city.tz, hour)
  const coords = formatCoords(city, lang)
  const { index, days } = termOf(city)
  const temperature = w && `${weatherName(w.code, lang)} ${w.temperature.toFixed(0)}°C`
  const styleName = t.styles[style.id]
  const place = cityName(city, lang)
  return {
    title: city.name,
    place,
    subtitle: [zh ? city.latin !== city.name && city.latin : place, countryName(city.country, lang)].filter(Boolean).join(zh ? '，' : ', '),
    english: !zh,
    seals: [sealOf(city), style.seal],
    when: zh
      ? { vertical: `${lunar} ${period(hour)}`, horizontal: `${lunar}　${time}` }
      : same(`${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: city.tz }).format(date)}, ${time}`),
    coords: zh ? { vertical: hanDigits(coords), horizontal: coords } : same(coords),
    term: season === 'live' ? same(t.termSince(t.terms[index], days ? (zh ? hanNumber(days) : String(days)) : '')) : null,
    weather: w && temperature ? (zh ? { vertical: `${weatherName(w.code, lang)} ${hanTemperature(w.temperature)}`, horizontal: temperature } : same(temperature)) : null,
    style: zh ? { vertical: `${styleName}设色`, horizontal: styleName } : same(`${styleName} style`),
    // 署名是地图和天气数据的使用条件，所有版式都必须保留
    credits: [
      '© OpenStreetMap contributors　© OpenMapTiles　OpenFreeMap',
      'openstreetmap.org/copyright', // 图片里点不开链接，要写出网址
      [`${t.terrain} Terrain Tiles`, live && `${t.weather} Open-Meteo`, stars && `${t.stars} Stellarium, HYG (CC BY-SA)`].filter(Boolean).join('　'),
      [new Intl.DateTimeFormat('sv-SE', { timeZone: city.tz }).format(date), estimated > 0 && t.estimatedShare(Math.round(estimated * 100))]
        .filter(Boolean)
        .join('　'),
    ],
    japanese: city.country === 'JP',
    colors: {
      paper: colors['--paper'],
      ink: colors['--ink'],
      silk: style.mount,
      onPicture: [colors['--accent'], colors['--on-accent']],
      onPaper: contrast(style.accent[0], '#f5efe0') < 3 ? RED : style.accent, // 金和贝色盖在白纸上看不见
    },
  }
}

/** 两座城市相隔多少公里，沿地球表面量 */
function distance([lng1, lat1]: City['center'], [lng2, lat2]: City['center']) {
  const rad = Math.PI / 180
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** 双城合璧的题记 */
export function pairData(lang: Lang, [first, a]: [City, PosterData], [second, b]: [City, PosterData]): PosterData {
  const t = TEXT[lang]
  const km = distance(first.center, second.center)
  const rounded = km < 100 ? Math.max(1, Math.round(km)) : Math.round(km / 10) * 10
  const text = t.apart(rounded.toLocaleString(lang))
  return {
    ...a,
    place: t.both(a.place, b.place),
    japanese: a.japanese || b.japanese,
    pair: { own: a.place, other: b, apart: { vertical: lang === 'zh' ? t.apart(hanNumber(rounded)) : text, horizontal: text } },
  }
}
