import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { searchCity } from '../api/nominatim'
import { CITIES, type City } from '../data/cities'
import { cityName, countryName, useText } from '../i18n'
import { chineseHour, formatHour, localHour } from '../scene/sun'
import HomeSearch from './HomeSearch'

function matchLocal(query: string): City[] {
  const q = query.trim().toLowerCase()
  if (!q) return CITIES
  return CITIES.filter(
    (c) =>
      c.name.includes(q) ||
      c.latin?.toLowerCase().includes(q) ||
      // 条目名只做全等匹配，否则搜“京都”会命中“東京都”
      [c.wiki, ...(c.aliases ?? [])].some((alias) => alias.toLowerCase() === q),
  )
}

interface Props {
  onSelect: (city: City) => void
  onClose: (keyboard: boolean) => void // 用键盘关的要把焦点还回去
}

export default function CityPicker({ onSelect, onClose }: Props) {
  const { lang, t } = useText()
  const [query, setQuery] = useState('')
  const [remote, setRemote] = useState<City[] | null>(null) // 联网搜索的结果
  const [message, setMessage] = useState('')
  const [cursor, setCursor] = useState(-1)
  const [home, setHome] = useState(false) // 在“我家”那一页
  const root = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController>(null)
  const listId = useId()
  const options = remote ?? matchLocal(query)

  useEffect(() => () => request.current?.abort(), [])
  // 点到外面才关；只是切到别的窗口、点了面板里的文字时留着，已输入的字不丢
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (e.target instanceof Element && !root.current?.contains(e.target) && !e.target.closest('nav, header')) onClose(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  })
  useEffect(() => {
    if (cursor >= 0) document.getElementById(`${listId}-${cursor}`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, listId])

  function choose(city: City, keyboard = false) {
    onClose(keyboard)
    onSelect(city)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (cursor >= 0 && options[cursor]) return choose(options[cursor], true)
    if (!query.trim()) return
    if (options.length) return choose(options[0], true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setMessage(t.searching)
    try {
      const found = await searchCity(query, lang, controller.signal)
      if (controller.signal.aborted) return
      setMessage(found.length ? '' : t.notFound)
      setRemote(found)
    } catch {
      if (!controller.signal.aborted) setMessage(t.searchFailed)
    }
  }

  function navigate(e: KeyboardEvent) {
    // 中文输入法选词时的按键不处理
    if (e.nativeEvent.isComposing) return
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setCursor((c) => (c < 0 && step < 0 ? options.length - 1 : (c + step + options.length) % options.length))
    }
  }

  const hint = remote?.length
    ? t.searchCredit
    : options.length
      ? ''
      : t.searchHint

  return (
    <div
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.defaultPrevented) return
        e.preventDefault() // 骑鹤、挂画也听 Esc，这一下只关面板
        onClose(true)
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) onClose(false)
      }}
      className="flex max-h-full flex-col panel overflow-hidden"
    >
      <div role="group" aria-label={t.searchLabel} className="flex shrink-0 gap-1 px-2 pt-2">
        {[false, true].map((at) => (
          <button key={String(at)} type="button" className="chip" aria-pressed={at === home} title={at ? t.homeHint : undefined} onClick={() => setHome(at)}>
            {at ? t.home : t.cities}
          </button>
        ))}
      </div>
      {home ? <HomeSearch onChoose={(city) => choose(city)} /> : <form role="search" onSubmit={submit} className="flex min-h-0 flex-col">
      <input
        autoFocus
        role="combobox"
        aria-label={t.searchLabel}
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={cursor >= 0 ? `${listId}-${cursor}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        placeholder={t.searchPlaceholder}
        onChange={(e) => {
          request.current?.abort()
          setQuery(e.target.value)
          setRemote(null)
          setMessage('')
          setCursor(-1)
        }}
        onKeyDown={navigate}
        className="m-2 shrink-0 rounded-sm bg-fill px-3 py-2.5 text-base outline-none placeholder:text-sub"
      />
      <ul id={listId} role="listbox" aria-label={t.cities} className="min-h-0 overflow-y-auto px-2 pb-2">
        {options.map((c, i) => (
          <li
            key={`${c.name}-${c.center}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === cursor}
            // 阻止输入框先失焦，否则列表会在点击生效前关闭
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
            className="flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2 hover:bg-fill aria-selected:bg-fill"
          >
            <span className="shrink-0 text-[15px]">{cityName(c, lang)}</span>
            <span className="min-w-0 flex-1 truncate text-sub">{[c.region, countryName(c.country, lang)].filter(Boolean).join(lang === 'zh' ? '，' : ', ')}</span>
            <span className="shrink-0 text-sub">{(lang === 'zh' ? chineseHour : formatHour)(localHour(c.tz))}</span>
          </li>
        ))}
      </ul>
      <p role="status" className="shrink-0 px-5 pb-3 text-xs text-sub empty:hidden">
        {message || hint}
      </p>
      </form>}
    </div>
  )
}
