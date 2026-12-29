import { DEFAULT_INFILL, type City } from '../data/cities'
import { fetchJson } from './http'

// 使用政策 https://operations.osmfoundation.org/policies/nominatim/
// 每秒最多 1 次、结果必须缓存、必须署名、禁止输入联想（只在用户提交时调用）
const INTERVAL = 1100
const CACHE_KEY = 'nominatim-cache-v2'
const CACHE_SIZE = 100

interface Place {
  lat: string
  lon: string
  name: string
  addresstype: string
  address?: { country?: string; state?: string; province?: string }
  namedetails?: Record<string, string>
}

const PREFERRED = ['city', 'town', 'municipality']
const ACCEPTED = [...PREFERRED, 'village', 'county', 'state', 'province', 'region', 'borough', 'suburb', 'city_district', 'district']

let nextSlot = 0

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

/** 时区未知时按经度粗算，拿到 Open-Meteo 的结果后会替换 */
function roughTimezone(lng: number): string {
  const offset = Math.round(lng / 15)
  return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}` // Etc 时区的正负号与习惯相反
}

export async function searchCity(query: string, signal: AbortSignal): Promise<City[]> {
  const key = query.trim().toLowerCase()
  const cache = readCache()
  if (cache[key]) return cache[key]

  const now = Date.now()
  const start = Math.max(now, nextSlot)
  nextSlot = start + INTERVAL
  await new Promise((resolve) => setTimeout(resolve, start - now))
  signal.throwIfAborted()

  const params = new URLSearchParams({
    q: query.trim(),
    format: 'jsonv2',
    limit: '10',
    featureType: 'settlement', // 排除同名车站、街道等
    addressdetails: '1',
    namedetails: '1',
    'accept-language': 'zh-CN,zh,en',
  })
  const places = await fetchJson<Place[]>(`https://nominatim.openstreetmap.org/search?${params}`, signal)
  const cities = places
    .filter((p) => ACCEPTED.includes(p.addresstype))
    // 城市优先：省级结果的坐标是行政区几何中心，可能离市区上百公里
    .sort((a, b) => Number(PREFERRED.includes(b.addresstype)) - Number(PREFERRED.includes(a.addresstype)))
    .map((p): City => {
      const center: City['center'] = [Number(p.lon), Number(p.lat)]
      return {
        name: firstName(p.name),
        latin: firstName(p.namedetails?.['name:en']) || undefined,
        country: firstName(p.address?.country),
        region: firstName(p.address?.state ?? p.address?.province),
        center,
        bearing: 0,
        tz: roughTimezone(center[0]),
        infillFloors: DEFAULT_INFILL,
        wiki: firstName(p.name),
        experimental: true,
      }
    })
    // 同一座城市常同时有点和面两条结果
    .filter((c, i, all) => all.findIndex((o) => o.name === c.name && near(o.center, c.center)) === i)
    .slice(0, 5)

  const entries = [...Object.entries(cache), [key, cities] as const].slice(-CACHE_SIZE)
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 存储已满时不缓存，不影响本次结果
  }
  return cities
}
