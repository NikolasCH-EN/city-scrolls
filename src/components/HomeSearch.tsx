import { useEffect, useRef, useState, type FormEvent } from 'react'
import { addressAt, homeOf, searchAddress, type Address } from '../api/nominatim'
import type { City } from '../data/cities'
import { useText } from '../i18n'

/** 画我家：搜一个地址，或者用当前位置 */
export default function HomeSearch({ onChoose }: { onChoose: (home: City) => void }) {
  const { lang, t } = useText()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Address[]>([])
  const [message, setMessage] = useState('')
  const request = useRef<AbortController>(null)
  useEffect(() => () => request.current?.abort(), [])

  /** 同一时间只做一件事，后来的顶掉先前的 */
  async function run(note: string, work: (signal: AbortSignal) => Promise<string>) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setMessage(note)
    try {
      const result = await work(controller.signal)
      if (!controller.signal.aborted) setMessage(result)
    } catch (e) {
      if (!controller.signal.aborted) setMessage(e instanceof GeolocationPositionError ? t.locateFailed : t.searchFailed)
    }
  }
  const choose = (address: Address) =>
    run(t.preparing, async (signal) => {
      const home = await homeOf(address, lang, signal)
      onChoose(home.name ? home : { ...home, name: t.homeTag, wiki: '' })
      return ''
    })
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    run(t.searching, async (signal) => {
      const list = await searchAddress(query, lang, signal)
      if (!signal.aborted) setFound(list)
      return list.length ? t.homeCredit : t.homeNotFound
    })
  }
  const locate = () =>
    run(t.locating, async (signal) => {
      const { coords } = await new Promise<GeolocationPosition>((done, fail) => navigator.geolocation.getCurrentPosition(done, fail, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }))
      signal.throwIfAborted()
      await choose(await addressAt([coords.longitude, coords.latitude], lang, signal))
      return ''
    })

  return (
    <form role="search" onSubmit={submit} className="flex min-h-0 flex-col">
      <div className="m-2 flex shrink-0 gap-1">
        <input
          autoFocus
          aria-label={t.homeLabel}
          autoComplete="street-address"
          enterKeyHint="search"
          value={query}
          placeholder={t.homePlaceholder}
          onChange={(e) => {
            request.current?.abort()
            setQuery(e.target.value)
            setFound([])
            setMessage('')
          }}
          className="min-w-0 flex-1 rounded-sm bg-fill px-3 py-2.5 text-base outline-none placeholder:text-sub"
        />
        <button className="chip bg-accent text-on-accent">{t.search}</button>
      </div>
      <ul aria-label={t.homeResults} className="min-h-0 overflow-y-auto px-2 empty:hidden">
        {found.map((a) => (
          <li key={String(a.center)}>
            <button type="button" className="w-full rounded-sm px-3 py-2 text-left hover:bg-fill" onClick={() => choose(a)}>
              <span className="block">{a.name}</span>
              <span className="block truncate text-sm text-sub">{a.detail}</span>
            </button>
          </li>
        ))}
      </ul>
      {'geolocation' in navigator && found.length === 0 && (
        <button type="button" className="chip mx-2 self-start" onClick={locate}>
          {t.locate}
        </button>
      )}
      <p role="status" className="shrink-0 px-5 pt-2 pb-3 text-xs leading-relaxed text-sub">
        {message || t.homePrivacy}
      </p>
    </form>
  )
}
