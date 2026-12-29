import { useEffect, useMemo, useRef, useState } from 'react'
import { atmosphereOf, fetchWeather, weatherName } from './api/weather'
import { fetchArticle } from './api/wikipedia'
import CameraControls, { type Motion } from './components/CameraControls'
import CityPicker from './components/CityPicker'
import ErrorNotice from './components/ErrorNotice'
import InfoPanel from './components/InfoPanel'
import PosterDialog from './components/PosterDialog'
import ThemePicker from './components/ThemePicker'
import TimeRuler from './components/TimeRuler'
import TokenGate from './components/TokenGate'
import { CITIES, formatCoords, type City } from './data/cities'
import { useAsync } from './hooks/useAsync'
import { useMinute } from './hooks/useMinute'
import { flyToCity, startOrbit } from './map/camera'
import MapView from './map/MapView'
import type { BuildingStats } from './map/scene'
import { formatHour, localHour, toDate } from './map/sun'
import { isDarkScene, THEMES, type ThemeId } from './map/themes'
import { dissolve } from './map/transition'
import { readToken } from './token'

const WEATHER_REFRESH = 15 * 60_000
const TOUR_INTERVAL = 30_000 // 每座城市约加载 100 块瓦片，太快会被限速

function Workbench({ token }: { token: string }) {
  const [picked, setPicked] = useState(CITIES[0])
  const [themeId, setThemeId] = useState<ThemeId>('real')
  const [chosenHour, setChosenHour] = useState<number | null>(null) // null 表示与当地时间同步
  const [motion, setMotion] = useState<Motion>('none')
  const [searching, setSearching] = useState(false)
  const [panel, setPanel] = useState(false)
  const [poster, setPoster] = useState(false)
  const [stats, setStats] = useState<BuildingStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [transitions, setTransitions] = useState(0) // 进行中的画面过渡数
  const heading = useRef<HTMLButtonElement>(null)
  useMinute()

  const weather = useAsync(picked.center.join(), (signal) => fetchWeather(picked.center, signal), WEATHER_REFRESH)
  const article = useAsync(picked.wiki, (signal) => fetchArticle(picked.wiki, signal))
  const w = weather.data

  // 搜索来的城市起初只有粗略时区，天气接口返回后换成准确的
  const timezone = w?.timezone
  const city = useMemo(
    () => (picked.experimental && timezone ? { ...picked, tz: timezone } : picked),
    [picked, timezone],
  )
  const hour = chosenHour ?? localHour(city.tz)
  const atmosphere = useMemo(() => (themeId === 'real' && w ? atmosphereOf(w) : null), [themeId, w])
  const scene = useMemo(() => ({ city, themeId, hour, atmosphere }), [city, themeId, hour, atmosphere])

  // 旧画面还定在屏幕上时，界面深浅先不变，等新画面出现再一起换
  const tone = useRef('light')
  if (transitions === 0) tone.current = isDarkScene(scene) ? 'dark' : 'light'
  const during = (transition: Promise<unknown>) => {
    setTransitions((n) => n + 1)
    transition.finally(() => setTransitions((n) => n - 1))
  }

  function show(next: City) {
    during(
      flyToCity(next, () => {
        setPicked(next)
        if (next !== picked) setStats(null)
      }),
    )
  }

  function selectCity(next: City) {
    if (motion === 'tour') setMotion('none') // 否则稍后会被巡游带走
    show(next)
  }

  function closeSearch() {
    setSearching(false)
    heading.current?.focus()
  }

  const moving = motion !== 'none' && !poster
  useEffect(() => (moving ? startOrbit(() => setMotion('none')) : undefined), [moving])
  useEffect(() => {
    if (motion !== 'tour' || poster) return
    const timer = setTimeout(() => show(CITIES[(CITIES.indexOf(picked) + 1) % CITIES.length]), TOUR_INTERVAL)
    return () => clearTimeout(timer)
  }, [motion, poster, picked])

  useEffect(() => {
    const openSearch = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range'
      if (e.key !== '/' || typing || document.querySelector('dialog[open]')) return
      e.preventDefault()
      setSearching(true)
    }
    window.addEventListener('keydown', openSearch)
    return () => window.removeEventListener('keydown', openSearch)
  }, [])

  const now = ['当地 ' + formatHour(localHour(city.tz)), w && weatherName(w.code), w && `${w.temperature.toFixed(0)}°C`]

  return (
    <div data-tone={tone.current} className="relative h-dvh overflow-hidden text-text">
      <MapView token={token} scene={scene} onStats={setStats} onError={setError} onReady={() => setReady(true)} />

      <div aria-hidden className="scrim pointer-events-none absolute top-0 left-0 h-64 w-[min(44rem,100%)] short:h-32" />
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 px-6 pt-5 *:pointer-events-auto max-md:px-4 max-md:pt-4 short:pt-2">
        <div className="min-w-0">
          <h1>
            <button
              ref={heading}
              aria-expanded={searching}
              title="切换城市，快捷键 /"
              onClick={() => setSearching(true)}
              className="flex max-w-full items-center gap-3 rounded-lg font-display text-6xl leading-tight max-md:text-4xl short:text-2xl"
            >
              <span className="truncate">{city.name}</span>
              <svg aria-hidden viewBox="0 0 16 16" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="m3 6 5 5 5-5" />
              </svg>
            </button>
          </h1>
          <p className="mt-1 truncate text-[15px] short:text-xs">{[city.latin, city.country].filter(Boolean).join('，')}</p>
          <p className="mt-0.5 flex items-center gap-3 text-[15px] tabular-nums short:hidden">
            {now.filter(Boolean).join('  ')}
            <button
              aria-expanded={panel}
              onClick={() => setPanel((open) => !open)}
              className="-my-2 py-2 underline decoration-1 underline-offset-4 hover:decoration-2"
            >
              {panel ? '收起资料' : '城市资料'}
            </button>
          </p>
        </div>
        <button
          onClick={() => setPoster(true)}
          // 画面残缺或天气还没回来时，导出的海报会缺内容
          disabled={!ready || Boolean(error) || weather.loading}
          className="shrink-0 rounded-xl bg-text px-4 py-2.5 font-medium text-surface shadow-lift hover:opacity-85 disabled:opacity-45 short:py-1.5"
        >
          生成海报
        </button>
      </header>

      {panel && (
        <div className="pointer-events-none absolute top-42 bottom-46 left-6 z-10 w-85 *:pointer-events-auto max-md:inset-x-3 max-md:top-32 max-md:bottom-11 max-md:w-auto short:top-2">
          <InfoPanel city={city} weather={weather} article={article} stats={stats} onClose={() => setPanel(false)} />
        </div>
      )}
      {searching && (
        <div className="pointer-events-none absolute top-24 bottom-46 left-6 z-20 w-90 *:pointer-events-auto max-md:inset-x-3 max-md:top-16 max-md:w-auto short:top-2 short:bottom-9">
          <CityPicker onSelect={selectCity} onClose={closeSearch} />
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 bottom-10 grid justify-items-center gap-3 *:pointer-events-auto short:bottom-8">
        {error ? (
          <ErrorNotice message={error} />
        ) : (
          !ready && (
            <p role="status" className="rounded-xl bg-surface px-4 py-2.5 shadow-lift">
              正在加载地图
            </p>
          )
        )}
        <section
          aria-label="控制台"
          className="flex w-full max-w-4xl items-center gap-6 rounded-2xl bg-surface px-5 py-3 shadow-lift max-md:flex-wrap max-md:gap-x-4 max-md:gap-y-2 max-md:px-3 short:flex-nowrap short:gap-4 short:overflow-x-auto short:py-1.5"
        >
          <ThemePicker value={themeId} onChange={(next) => next !== themeId && during(dissolve(() => setThemeId(next)))} />
          <div className="flex min-w-0 flex-1 max-md:order-first max-md:basis-full short:order-none short:min-w-56 short:basis-0">
            <TimeRuler
              city={city}
              themeId={themeId}
              hour={hour}
              live={chosenHour === null}
              onHour={setChosenHour}
              onLive={() => setChosenHour(null)}
            />
          </div>
          <CameraControls motion={motion} onMotion={setMotion} />
        </section>
      </div>

      {poster && (
        <PosterDialog
          onClose={() => setPoster(false)}
          data={{
            title: city.name,
            latin: city.latin ?? '',
            country: city.country,
            coords: formatCoords(city.center),
            date: new Intl.DateTimeFormat('sv-SE', { timeZone: city.tz }).format(toDate(city.tz, hour)),
            time: formatHour(hour),
            weather: w ? `${weatherName(w.code)} ${w.temperature.toFixed(0)}°C` : '',
            elevation: w ? `${Math.round(w.elevation)} m` : '',
            theme: THEMES.find((t) => t.id === themeId)!.name,
          }}
        />
      )}
    </div>
  )
}

export default function App() {
  const [token, setToken] = useState(readToken)
  return token ? <Workbench token={token} /> : <TokenGate onSubmit={setToken} />
}
