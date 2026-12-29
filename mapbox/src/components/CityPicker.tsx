import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { searchCity } from '../api/nominatim'
import { CITIES, type City } from '../data/cities'
import { skyColor } from '../map/sky'
import { formatHour, localHour, sunAt } from '../map/sun'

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

/** 圆点颜色是当地此刻的天色 */
function LocalTime({ city }: { city: City }) {
  const hour = localHour(city.tz)
  return (
    <span className="flex shrink-0 items-center gap-2 tabular-nums">
      {formatHour(hour)}
      <span aria-hidden className="size-2.5 rounded-full" style={{ background: skyColor(sunAt(city, hour).altitude) }} />
    </span>
  )
}

interface Props {
  onSelect: (city: City) => void
  onClose: () => void
}

export default function CityPicker({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [remote, setRemote] = useState<City[] | null>(null) // 联网搜索的结果
  const [message, setMessage] = useState('')
  const [cursor, setCursor] = useState(-1)
  const root = useRef<HTMLFormElement>(null)
  const request = useRef<AbortController>(null)
  const listId = useId()
  const options = remote ?? matchLocal(query)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (cursor >= 0) document.getElementById(`${listId}-${cursor}`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, listId])

  function choose(city: City) {
    onClose()
    onSelect(city)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (cursor >= 0 && options[cursor]) return choose(options[cursor])
    if (!query.trim()) return
    if (options.length) return choose(options[0])
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setMessage('正在搜索')
    try {
      const found = await searchCity(query, controller.signal)
      if (controller.signal.aborted) return
      setMessage(found.length ? '' : '没有找到这座城市，换个写法试试')
      setRemote(found)
    } catch {
      if (!controller.signal.aborted) setMessage('搜索失败，请检查网络后重试')
    }
  }

  function navigate(e: KeyboardEvent) {
    // 中文输入法选词时的按键不处理
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') onClose()
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setCursor((c) => (c < 0 && step < 0 ? options.length - 1 : (c + step + options.length) % options.length))
    }
  }

  const hint = remote?.length
    ? '搜索结果来自 © OpenStreetMap，建筑数据未经核对'
    : options.length
      ? ''
      : '按回车在 OpenStreetMap 中搜索'

  return (
    <form
      ref={root}
      role="search"
      onSubmit={submit}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget)) onClose()
      }}
      className="flex max-h-full flex-col overflow-hidden rounded-2xl bg-surface shadow-lift"
    >
      <input
        autoFocus
        role="combobox"
        aria-label="搜索城市"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={cursor >= 0 ? `${listId}-${cursor}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        placeholder="搜索任意城市"
        onChange={(e) => {
          request.current?.abort()
          setQuery(e.target.value)
          setRemote(null)
          setMessage('')
          setCursor(-1)
        }}
        onKeyDown={navigate}
        className="m-2 shrink-0 rounded-lg bg-fill px-3 py-2.5 text-base outline-none placeholder:text-sub"
      />
      <ul id={listId} role="listbox" aria-label="城市" className="min-h-0 overflow-y-auto px-2 pb-2">
        {options.map((c, i) => (
          <li
            key={`${c.name}-${c.center}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === cursor}
            // 阻止输入框先失焦，否则列表会在点击生效前关闭
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-fill aria-selected:bg-fill"
          >
            <span className="shrink-0 text-[15px] font-medium">{c.name}</span>
            <span className="min-w-0 flex-1 truncate text-sub">{[c.region, c.country].filter(Boolean).join('，')}</span>
            {/* 搜索结果的时区还不准确，不显示时间 */}
            {!c.experimental && <LocalTime city={c} />}
          </li>
        ))}
      </ul>
      <p role="status" className="shrink-0 px-5 pb-3 text-xs text-sub empty:hidden">
        {message || hint}
      </p>
    </form>
  )
}
