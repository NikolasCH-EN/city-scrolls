import tzLookup from '@photostructure/tz-lookup'
import { CITIES, DEFAULT_FLOORS, type City } from '../data/cities'
import type { Lang } from '../i18n'
import { fetchJson } from './http'

// 使用政策 https://operations.osmfoundation.org/policies/nominatim/
// 每秒最多 1 次、结果必须缓存、必须署名、禁止输入联想（只在用户提交时调用）
const INTERVAL = 1100
const CACHE_KEY = 'nominatim-cache-v7'
const CACHE_SIZE = 100

interface Place {
  lat: string
  lon: string
  name: string
  addresstype: string
  address?: { country_code?: string; state?: string; province?: string }
  namedetails?: Record<string, string>
}

const PREFERRED = ['city', 'town', 'municipality']
const ACCEPTED = [...PREFERRED, 'village', 'county', 'state', 'province', 'region', 'borough', 'suburb', 'city_district', 'district']

let sent = 0
/** 排队，保证每秒最多一次。等的时候作废了就不占名额 */
async function turn(signal: AbortSignal) {
  for (let wait; (wait = sent + INTERVAL - Date.now()) > 0; ) {
    await new Promise((resolve) => setTimeout(resolve, wait))
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  sent = Date.now()
}

/** 名称里常并列多种写法，如“纽约;紐約”“Bruxelles / Brussel”，只取第一种 */
const firstName = (name = '') => name.split(/[;/]/)[0].trim()

function near([lng1, lat1]: City['center'], [lng2, lat2]: City['center']) {
  return Math.hypot((lng1 - lng2) * Math.cos((lat1 * Math.PI) / 180), lat1 - lat2) < 0.3 // 约 33 km
}

function readCache(): Record<string, City[]> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** 新疆法定使用北京时间 */
const timezoneOf = ([lng, lat]: City['center']) => tzLookup(lat, lng).replace('Asia/Urumqi', 'Asia/Shanghai')

const chineseName = ({ name, namedetails: n }: Place) => firstName(n?.['name:zh-Hans'] ?? n?.['name:zh-CN'] ?? n?.['name:zh'] ?? name)

/** keep 为假时不在本机留下记录 */
export async function searchCity(query: string, lang: Lang, signal: AbortSignal, keep = true): Promise<City[]> {
  const key = `${lang}:${query.trim().toLowerCase()}`
  const cache = readCache()
  if (cache[key]) return cache[key]

  await turn(signal)

  const params = new URLSearchParams({
    q: query.trim(),
    format: 'jsonv2',
    limit: '10',
    featureType: 'settlement', // 排除同名车站、街道等
    addressdetails: '1',
    namedetails: '1',
    'accept-language': lang === 'zh' ? 'zh-CN,zh,en' : 'en,zh',
  })
  const places = await fetchJson<Place[]>(`https://nominatim.openstreetmap.org/search?${params}`, signal)
  const cities = places
    .filter((p) => ACCEPTED.includes(p.addresstype))
    // 城市优先：省级结果的坐标是行政区几何中心，可能离市区上百公里
    .sort((a, b) => Number(PREFERRED.includes(b.addresstype)) - Number(PREFERRED.includes(a.addresstype)))
    .map((p): City => {
      const center: City['center'] = [Number(p.lon), Number(p.lat)]
      return {
        name: chineseName(p).replace(/^(.{2,})市$/, '$1'), // 题款写“成都”，不写“成都市”
        latin: firstName(p.namedetails?.['name:en'] ?? p.namedetails?.name ?? p.name),
        country: (p.address?.country_code ?? '').toUpperCase(),
        region: firstName(p.address?.state ?? p.address?.province),
        center,
        look: 30,
        tz: timezoneOf(center),
        floors: DEFAULT_FLOORS,
        wiki: chineseName(p),
        experimental: true,
      }
    })
    // 同一座城市常同时有点和面两条结果
    .filter((c, i, all) => all.findIndex((o) => (o.name === c.name || o.latin === c.latin) && near(o.center, c.center)) === i)
    .slice(0, 5)

  if (!keep) return cities
  const entries = [...Object.entries(cache), [key, cities] as const].slice(-CACHE_SIZE)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 存储已满时不缓存，不影响本次结果
  }
  return cities
}

// 画我家。地址只在网页开着时记在内存里，不存到本机，也不写进网址

export interface Address {
  name: string
  detail: string
  center: City['center']
  parts: string[] // 从小到大的各级地名
  town: string // 所在的城市
}
interface Found {
  lat: string
  lon: string
  name: string
  display_name: string
  address?: Record<string, string>
}

const languageOf = (lang: Lang) => (lang === 'zh' ? 'zh-CN,zh,en' : 'en,zh')

function addressOf({ lat, lon, name, display_name, address: a = {} }: Found): Address {
  const parts = display_name.split(/[,，]/).map(firstName)
  // 中国的数据常把区写在 city 里，真正的城市要从完整地名里找
  const town = parts.find((p) => /^\p{Script=Han}{2,}市$/u.test(p)) ?? firstName(a.city ?? a.town ?? a.municipality ?? a.village ?? a.county ?? a.state)
  return { name: firstName(name) || parts[0], detail: parts.slice(1, -1).filter((p) => !/^\d[\d-]*$/.test(p)).join(/\p{Script=Han}/u.test(display_name) ? '，' : ', '), center: [Number(lon), Number(lat)], parts, town }
}
const asked = new Map<string, Address[]>()
export async function searchAddress(query: string, lang: Lang, signal: AbortSignal): Promise<Address[]> {
  const key = `${lang}:${query.trim().toLowerCase()}`
  const known = asked.get(key)
  if (known) return known
  await turn(signal)
  const params = new URLSearchParams({
    q: query.trim().replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, ''), // 汉字之间有空格反而搜不准
    format: 'jsonv2', limit: '10', layer: 'address,poi', addressdetails: '1', 'accept-language': languageOf(lang),
  })
  const found = await fetchJson<Found[]>(`https://nominatim.openstreetmap.org/search?${params}`, signal)
  const list = found
    .map(addressOf)
    // 一条路常分成好几段，挨得近的只留一段
    .filter((a, i, all) => all.findIndex((o) => o.name === a.name && near(o.center, a.center) && Math.hypot(o.center[0] - a.center[0], o.center[1] - a.center[1]) < 0.004) === i)
    .slice(0, 6)
  asked.set(key, list)
  return list
}

/** 当前位置在哪座城市。只把精确到一公里左右的坐标发出去 */
export async function addressAt(center: City['center'], lang: Lang, signal: AbortSignal): Promise<Address> {
  await turn(signal)
  const params = new URLSearchParams({
    lat: center[1].toFixed(2), lon: center[0].toFixed(2), format: 'jsonv2', zoom: '10', addressdetails: '1', 'accept-language': languageOf(lang),
  })
  const found = await fetchJson<Found | { error: string }>(`https://nominatim.openstreetmap.org/reverse?${params}`, signal)
  return 'error' in found ? { name: '', detail: '', center, parts: [], town: '' } : { ...addressOf(found), center }
}

const kilometres = ([lng1, lat1]: City['center'], [lng2, lat2]: City['center']) => Math.hypot((lng1 - lng2) * Math.cos((lat1 * Math.PI) / 180), lat1 - lat2) * 111

/** 以这个地址为中心的一幅画。城市的名字、楼层这些从所在的城市借来 */
export async function homeOf({ center, parts, town }: Address, lang: Lang, signal: AbortSignal): Promise<City> {
  const ranked = CITIES.map((c) => ({ c, far: kilometres(c.center, center) })).sort((a, b) => a.far - b.far)
  // 有别名的（曼哈顿）只是城市的一部分，光凭离得近不能算
  const known =
    ranked.find(({ c, far }) => far < 60 && parts.some((p) => p === c.name || p === `${c.name}市` || p === c.latin))?.c ?? ranked.find(({ c, far }) => far < 12 && !c.aliases)?.c
  const found = known ?? (town ? (await searchCity(town, lang, signal, false).catch(() => [])).find((c) => kilometres(c.center, center) < 100) : undefined)
  signal.throwIfAborted()
  const name = found?.name ?? town.replace(/^(.{2,})市$/, '$1')
  return {
    country: '', floors: DEFAULT_FLOORS, wiki: name, experimental: true, ...found,
    name, center,
    look: center[1] < 0 ? 180 : 0, // 从向阳的一面看过去
    zoom: 0.34,
    seal: '吾家',
    tz: timezoneOf(center),
    home: true,
  }
}
