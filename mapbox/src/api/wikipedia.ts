import { fetchJson } from './http'

export interface Article {
  extract: string
  url: string
  image?: { source: string; width: number; height: number }
}

interface Response {
  type: string
  extract?: string
  content_urls: { desktop: { page: string } }
  thumbnail?: Article['image']
}

export async function fetchArticle(title: string, signal: AbortSignal): Promise<Article | null> {
  const page = await fetchJson<Response>(
    `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    signal,
  )
  if (page.type !== 'standard' || !page.extract) return null
  return { extract: page.extract, url: page.content_urls.desktop.page, image: page.thumbnail }
}
