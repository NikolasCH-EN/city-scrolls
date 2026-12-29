import type { Lang } from '../i18n'
import { fetchJson, HttpError } from './http'

export interface Photo {
  source: string
  page: string // 图片说明页
  author: string
  license: string
  licenseUrl?: string
}
export interface Article {
  extract: string
  url: string
  image?: Photo
}

interface Response {
  type: string
  extract?: string
  content_urls: { desktop: { page: string } }
  thumbnail?: { source: string }
}

interface PhotoResponse {
  query: { pages: { imageinfo?: { descriptionurl: string; extmetadata: Record<string, { value: string } | undefined> }[] }[] }
}

/** 图片必须标出作者和许可。查不到，或不是维基共享资源里可自由使用的图，就不显示 */
async function fetchPhoto(source: string, signal: AbortSignal): Promise<Photo | undefined> {
  const file = new URL(source).pathname.match(/\/wikipedia\/commons\/(?:thumb\/)?\w\/\w\w\/([^/]+)/)?.[1]
  if (!file) return
  const params = new URLSearchParams({
    action: 'query',
    titles: `File:${decodeURIComponent(file)}`,
    prop: 'imageinfo',
    iiprop: 'extmetadata|url',
    iiextmetadatafilter: 'Artist|Attribution|LicenseShortName|LicenseUrl',
    format: 'json',
    formatversion: '2',
    origin: '*',
  })
  const { query } = await fetchJson<PhotoResponse>(`https://commons.wikimedia.org/w/api.php?${params}`, signal)
  const info = query.pages[0]?.imageinfo?.[0]
  const meta = info?.extmetadata
  // 作者一栏是 HTML，只取文字
  const text = (html = '') => new DOMParser().parseFromString(html, 'text/html').body.textContent!.replace(/\s+/g, ' ').trim()
  const author = text(meta?.Attribution?.value) || text(meta?.Artist?.value)
  const license = text(meta?.LicenseShortName?.value)
  if (!info || !author || !license) return
  const url = meta?.LicenseUrl?.value
  return { source, page: info.descriptionurl, author, license, licenseUrl: url && /^https?:/.test(url) ? url : undefined }
}

export async function fetchArticle(title: string, lang: Lang, signal: AbortSignal): Promise<Article | null> {
  const page = await fetchJson<Response>(
    `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    signal,
  ).catch((e) => {
    if (e instanceof HttpError && e.status === 404) return null
    throw e
  })
  if (page?.type !== 'standard' || !page.extract) return null
  return { extract: page.extract, url: page.content_urls.desktop.page, image: page.thumbnail && (await fetchPhoto(page.thumbnail.source, signal).catch(() => undefined)) }
}
