import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { atmosphereOf, fetchWeather } from './api/weather'
import { fetchArticle } from './api/wikipedia'
import CheckPanel from './components/CheckPanel'
import CityPicker from './components/CityPicker'
import Controls from './components/Controls'
import InfoPanel from './components/InfoPanel'
import Partner from './components/Partner'
import PosterDialog from './components/PosterDialog'
import RideView from './components/RideView'
import HangView from './components/HangView'
import HomeTag from './components/HomeTag'
import ScrollView from './components/ScrollView'
import SkyView from './components/SkyView'
import Volume from './components/Volume'
import { CITIES, sealOf, type City } from './data/cities'
import { useAsync } from './hooks/useAsync'
import { useMinute } from './hooks/useMinute'
import { cityName, initialLang, LangContext, rememberLang, TEXT, weatherName } from './i18n'
import { pairData, posterData } from './poster/data'
import type { Signet } from './poster/signet'
import type { Stats } from './scene/buildings'
import { festivalOf, type Show } from './scene/festival'
import { interfaceColors, staged, type Sky } from './scene/look'
import { termOf, type Season } from './scene/season'
import { Stage } from './scene/stage'
import { STYLES, type Style } from './scene/styles'
import { chineseHour, formatHour, localHour, sunAt } from './scene/sun'
import { momentsOf, viewAt, type Moment } from './scene/views'
import { Ambience, sceneryOf } from './sound/ambience'
import { openStudio, restStudio } from './sound/studio'

const WEATHER_REFRESH = 15 * 60_000
const TOUR_INTERVAL = 40_000
const ROAM_INTERVAL = 600_000 // 挂画时多久换一座城
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 双城合璧的另一座城；stage 为空是还没画好 */
interface Pair {
  city: City
  round: number // 重试时加一
  stage: Stage | null
  stats: Stats | null
  failed: boolean
}

type Panel = 'cities' | 'info' | 'poster' | 'check' | null

export default function App() {
  const [lang, setLang] = useState(initialLang)
  const t = TEXT[lang]
  const [city, setCity] = useState(CITIES[0]) // 画面上的城市
  const [loading, setLoading] = useState<City | null>(CITIES[0])
  const [failed, setFailed] = useState<City | null>(null)
  const [broken, setBroken] = useState<'unsupported' | 'contextLost' | null>(null) // 显卡出问题，只能刷新
  const [stats, setStats] = useState<Stats | null>(null)
  const [style, setStyle] = useState(STYLES[0])
  const [sky, setSky] = useState<Sky>('live')
  const [season, setSeason] = useState<Season>('live')
  const [festive, setFestive] = useState<Show | 'live' | null>('live') // live 表示逢年过节才有
  const [chosen, setChosen] = useState<Moment['id'] | number | null>(null) // 数字是自己拖出来的钟点，null 表示与当地时间同步
  const [panel, setPanel] = useState<Panel>(location.hash === '#check' ? 'check' : null) // 网址末尾加 #check 直接打开检测页
  const [turning, setTurning] = useState(false)
  const [touring, setTouring] = useState(false)
  const [unrolled, setUnrolled] = useState(false) // 横向长卷
  const [gazing, setGazing] = useState(false) // 观星
  const [riding, setRiding] = useState(false) // 骑鹤
  const [painting, setPainting] = useState(false) // 骑鹤时要不要露出画法面板
  const [hanging, setHanging] = useState(false) // 挂画
  const [framed, setFramed] = useState(false)
  const [roaming, setRoaming] = useState(false)
  const before = useRef<(() => void) | null>(null) // 挂画前的天气、时刻等，取下时还回去
  const touched = useRef(false) // 挂着的时候自己转过镜头，就不再替他换角度
  const borrowed = useRef<{ sky: Sky | null; chosen: typeof chosen | undefined }>({ sky: null, chosen: undefined }) // 为了看星改过的天气和时刻，退出时还回去
  const [signet, setSignet] = useState<Signet>({ text: '', kind: 'zhu' }) // 私章只留到关掉网页
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const [pair, setPair] = useState<Pair | null>(null)
  const [choosing, setChoosing] = useState(false) // 正在挑另一座城
  const [brush, setBrush] = useState<'drawing' | 'signing' | null>(null) // 落笔成画：先作画，再题款盖印
  const [bare, setBare] = useState<number | null>(null) // 见山：楼群隐去多少，null 表示没有打开
  const [sounding, setSounding] = useState(false) // 环境声
  const [listening, setListening] = useState(false) // 正在听城
  const ambience = useRef<Ambience>(null)
  const container = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLButtonElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)
  useMinute()

  const weather = useAsync(city.center.join(), (signal) => fetchWeather(city.center, signal), WEATHER_REFRESH)
  const entry = (lang === 'en' && city.latin) || city.wiki
  const article = useAsync(`${lang}:${entry}`, (signal) => fetchArticle(entry, lang, signal))
  const w = weather.data
  const { data: pairWeather, loading: pairWeatherLoading } = useAsync(`${pair?.city.center}`, (signal) => (pair ? fetchWeather(pair.city.center, signal) : Promise.resolve(null)), WEATHER_REFRESH)

  const today = new Date().toDateString()
  const moments = useMemo(() => momentsOf(city), [city, today])
  const hourAt = (at: City, list: Moment[]) => (typeof chosen === 'number' ? chosen : (list.find((m) => m.id === chosen)?.hour ?? localHour(at.tz)))
  const hour = hourAt(city, moments)
  const pairHour = useMemo(() => (pair ? hourAt(pair.city, momentsOf(pair.city)) : 0), [pair?.city, chosen, hour])
  const place = cityName(city, lang)
  const atmosphere = useMemo(() => (sky === 'live' ? (w ? atmosphereOf(w) : null) : staged(sky)), [sky, w])
  const pairAtmosphere = useMemo(() => (sky === 'live' ? (pairWeather ? atmosphereOf(pairWeather) : null) : staged(sky)), [sky, pairWeather])
  const show = festive === 'live' ? festivalOf(city.tz) : festive
  const starry = !unrolled && sunAt(city, hour).altitude < 0 // 星表来源要署名
  const colors = interfaceColors(style, city, hour)

  useLayoutEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.title = t.title
  }, [lang])

  useEffect(() => {
    let created: Stage
    try {
      created = new Stage(container.current!)
    } catch {
      setLoading(null)
      setBroken('unsupported')
      return
    }
    created.onLost = () => setBroken('contextLost')
    created.onUserMove = () => {
      setTurning(false)
      touched.current = true
    }
    created.onPainted = () => setBrush('signing')
    setStage(created)
    return () => {
      created.onLost = () => {}
      created.dispose()
    }
  }, [])

  useLayoutEffect(() => stage?.setScene({ city, style, hour, atmosphere, season, show }), [stage, city, style, hour, atmosphere, season, show, today])

  function visit(next: City) {
    if (!stage) return
    setLoading(next)
    setFailed(null)
    const paint = panel !== 'check' && !calm()
    stage
      .load(next, paint, () => {
        flushSync(() => {
          setCity(next)
          setBare(null)
          setGazing(false)
          giveBack()
          stage.gaze(false)
          setRiding(false)
          stage.mount(false)
          setBrush(paint ? 'drawing' : null)
        })
        const { current } = latest // 观星借用的时刻已经还回去
        return momentsOf(next).find((m) => m.id === current) ?? viewAt(next, typeof current === 'number' ? current : localHour(next.tz))
      })
      .then(
        (result) => {
          if (!result) return // 期间又选了别的城市
          setStats(result)
          setLoading(null)
        },
        (e) => {
          console.error(e)
          setLoading(null)
          setFailed(next)
        },
      )
  }
  const latest = useRef(chosen)
  latest.current = chosen

  useEffect(() => visit(CITIES[0]), [stage])

  useEffect(() => {
    if (ambience.current) ambience.current.volume = sounding ? (listening ? 0.4 : 1) : 0
    if (!sounding && !listening) restStudio()
  }, [sounding, listening])
  useEffect(() => {
    if (!stage || (!atmosphere && weather.loading)) return
    // 天气没取到时当作晴天
    const scenery = sceneryOf(atmosphere ?? { kind: 'clear', strength: 0, cloud: 0 }, stage.wet, sky === 'live' && w ? w.wind : null)
    if (riding) Object.assign(scenery, { wind: Math.min(1, scenery.wind + 0.35), water: scenery.water * 0.5 }) // 耳边的风声
    ambience.current?.set(scenery)
  }, [sounding, riding, atmosphere, stage, stats, sky, w, weather.loading])

  const moving = (turning || touring) && panel !== 'poster'
  useEffect(() => {
    if (stage) stage.turning = moving
  }, [stage, moving])
  useEffect(() => {
    if (!touring || loading || panel === 'poster') return
    const timer = setTimeout(() => visit(CITIES[(CITIES.indexOf(city) + 1) % CITIES.length]), TOUR_INTERVAL)
    return () => clearTimeout(timer)
  }, [touring, loading, panel, city])

  useEffect(() => {
    const openSearch = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range'
      if (e.key !== '/' || typing || document.querySelector('dialog[open], .mount, [data-hang]')) return
      e.preventDefault()
      setPanel('cities')
    }
    window.addEventListener('keydown', openSearch)
    return () => window.removeEventListener('keydown', openSearch)
  }, [])

  /** 整个画面一起变的操作，用溶解过渡 */
  const dissolve = (change: () => void) => (stage ? stage.transition(() => flushSync(change)) : change())

  function pickMoment(moment: Moment | null) {
    dissolve(() => setChosen(moment?.id ?? null))
    stage?.flyTo(moment ?? viewAt(city, localHour(city.tz)))
  }
  /** 观星时借用的天气和时刻，用户没再动过就恢复原样 */
  function giveBack() {
    const { sky: before, chosen: when } = borrowed.current
    if (before !== null) setSky((now) => (now === 'clear' ? before : now))
    if (when !== undefined) setChosen((now) => (now === 'night' ? when : now))
    borrowed.current = { sky: null, chosen: undefined }
  }
  function gaze(on: boolean) {
    if (!stage || on === gazing) return
    setTurning(false)
    setTouring(false)
    setPanel(null)
    dissolve(() => {
      stage.gaze(on)
      setGazing(on)
      if (on) {
        borrowed.current = { sky: null, chosen: undefined }
        if (atmosphere && atmosphere.kind !== 'clear') { // 雨雪雾天看不见星
          borrowed.current.sky = sky
          setSky('clear')
        }
        if (sunAt(city, hour).altitude > -9) {
          borrowed.current.chosen = chosen
          setChosen('night')
        }
      } else giveBack()
    })
  }
  function fly(on: boolean) {
    if (!stage || on === riding) return
    setTurning(false)
    setTouring(false)
    setPanel(null)
    dissolve(() => {
      if (on && gazing) giveBack()
      setGazing(false)
      stage.gaze(false)
      stage.mount(on)
      setRiding(on)
      setPainting(false)
      setBrush(null)
    })
  }
  useEffect(() => {
    if (stage) stage.hover = riding && panel === 'poster'
  }, [stage, riding, panel])
  function hang(on: boolean) {
    if (!stage || on === hanging) return
    setTurning(false)
    setTouring(false)
    setPanel(null)
    if (on) document.documentElement.requestFullscreen?.().catch(() => {}) // 苹果手机不支持，照样能挂
    else if (document.fullscreenElement) document.exitFullscreen()
    touched.current = false
    // 正在观星的话，取下时要还的是观星以前的样子
    const lent = gazing ? borrowed.current : { sky: null, chosen: undefined }
    const [hadSky, hadChosen] = [lent.sky !== null && sky === 'clear' ? lent.sky : sky, lent.chosen !== undefined && chosen === 'night' ? lent.chosen : chosen]
    dissolve(() => {
      if (on) {
        borrowed.current = { sky: null, chosen: undefined }
        setGazing(false)
        stage.gaze(false)
        before.current = () => {
          setSky(hadSky)
          setSeason(season)
          setFestive(festive)
          setChosen(hadChosen)
        }
        // 真实的天气、时间、季节和节日
        setSky('live')
        setSeason('live')
        setFestive('live')
        setChosen(null)
      } else before.current?.()
      setHanging(on)
    })
  }
  useEffect(() => {
    if (stage) stage.drifting = hanging && !calm()
  }, [stage, hanging])
  // 日出日落时转过去迎着太阳，过后再转回来
  const { altitude } = sunAt(city, hour)
  const glowing = altitude > -2 && altitude < 10
  useEffect(() => {
    if (hanging && !touched.current && !loading) stage?.flyTo(viewAt(city, hour))
  }, [hanging, glowing])
  useEffect(() => {
    if (!hanging || !roaming || loading) return
    const timer = setTimeout(() => visit(CITIES[(CITIES.indexOf(city) + 1) % CITIES.length]), ROAM_INTERVAL)
    return () => clearTimeout(timer)
  }, [hanging, roaming, loading, city])
  useEffect(() => {
    if (stage && location.hash === '#hang') hang(true) // 网址末尾加 #hang 直接挂起来
  }, [stage])
  const toggle = (name: Panel) => setPanel((open) => (open === name ? null : name))
  function openCheck() {
    // 检测时由检测页控制转动
    setTurning(false)
    setTouring(false)
    stage?.finish()
    setPanel('check')
  }
  const weatherText = sky === 'live' && w ? `${weatherName(w.code, lang)} ${w.temperature.toFixed(0)}°C` : ''
  // 楼高有多少是估算的，合卷时两城一起算
  const drawn = [stats, pair?.stage ? pair.stats : null].filter((s) => s !== null)
  const total = drawn.reduce((sum, s) => sum + s.count, 0)
  const estimated = total ? drawn.reduce((sum, s) => sum + s.estimated * s.count, 0) / total : 0
  const poster = () => {
    const live = sky === 'live' && Boolean(w || (pair?.stage && pairWeather))
    const own = { signet, ...posterData({ lang, city, hour, season, weather: sky === 'live' && w ? w : null, live, stars: starry, style, estimated, colors }) }
    if (!pair?.stage) return own
    const other = posterData({ lang, city: pair.city, hour: pairHour, season, weather: null, live, stars: false, style, estimated, colors })
    return pairData(lang, [city, own], [pair.city, other])
  }
  const separate = () => {
    setPair(null)
    setChoosing(false)
  }
  const drawable = stats !== null && loading === null && !weather.loading // 画面没备好或天气还没回来时，装裱出来会缺内容
  const seals: [string, string] = [sealOf(city), style.seal]

  return (
    <LangContext value={lang}>
      <div style={colors as CSSProperties} className={`relative h-dvh overflow-hidden text-text ${unrolled ? 'desk' : 'bg-surface'}`}>
        <div ref={sheet} className="absolute inset-0">
          {hanging && framed && <div aria-hidden className="matting" style={{ backgroundColor: style.mount }} />}
          {unrolled && <div aria-hidden className="mount" style={{ backgroundColor: style.mount }} />}
          <div ref={container} role="img" aria-label={t.painting(place)} className={unrolled ? 'picture' : hanging && framed ? 'framed' : 'absolute inset-0'} />
          {unrolled && stage && pair && !pair.failed && (
            <Partner
              key={`${pair.city.center} ${pair.round}`}
              lead={stage}
              scene={{ city: pair.city, style, hour: pairHour, atmosphere: pairAtmosphere, season, show: festive === 'live' ? festivalOf(pair.city.tz) : festive }}
              bare={bare ?? 0}
              onReady={(ready, drawn) => setPair((p) => p && { ...p, stage: ready, stats: drawn })}
              onFailed={() => setPair((p) => p && { ...p, stage: null, failed: true })}
            />
          )}
        </div>
        {unrolled && stage && (
          <ScrollView
            stage={stage}
            partner={pair?.stage ?? null}
            data={poster()}
            signet={signet}
            onSignet={setSignet}
            sheet={sheet}
            silent={bare !== null && bare > 0.6}
            onListen={setListening}
            sounding={sounding}
            pairing={pair !== null}
            waiting={pair !== null && !pair.failed && (!pair.stage || (sky === 'live' && pairWeatherLoading))}
            onPair={() => (pair ? separate() : setChoosing((on) => !on))}
            onClose={() => {
              setUnrolled(false)
              separate()
            }}
          />
        )}

        {gazing && stage && <SkyView stage={stage} slot={slot} onClose={() => gaze(false)} />}
        {city.home && stage && !loading && !unrolled && !gazing && !hanging && brush !== 'drawing' && (
          <HomeTag key={String(city.center)} stage={stage} slot={slot} choosing={!riding && bare === null && panel !== 'poster' && panel !== 'cities'} />
        )}
        {hanging && <HangView framed={framed} onFramed={() => setFramed((on) => !on)} roaming={roaming} onRoaming={() => setRoaming((on) => !on)} onClose={() => hang(false)} />}
        {riding && stage && (
          <RideView stage={stage} slot={slot} clear={panel === null} drawable={drawable} painting={painting} onPaint={() => setPainting((on) => !on)} onFrame={() => setPanel('poster')} onClose={() => fly(false)} />
        )}

        {!unrolled && <header className={`colophon ${brush ?? ''} ${hanging && framed ? 'm-[7vmin]' : ''} pointer-events-none absolute top-7 right-8 flex items-start gap-3.5 max-md:top-4 max-md:right-3.5 short:top-2 short:flex-col`}>
          <h1 lang="zh-CN" className="flex whitespace-nowrap text-6xl leading-none tracking-[0.08em] max-md:text-[44px] short:text-3xl" style={city.name.length > 5 ? { fontSize: `clamp(22px, (100dvh - 26rem) / ${city.name.length * 1.08}, 44px)` } : undefined}>
            <button ref={heading} title={t.switchCity} className="pointer-events-auto hover:text-accent" onClick={() => setPanel('cities')}>
              {city.name}
            </button>
          </h1>
          <div className="mt-1 grid gap-2 text-[17px] leading-tight tracking-[0.16em] whitespace-nowrap max-md:text-[15px] lang-en:tracking-[0.04em]">
            {lang === 'en' && place !== city.name && <p>{place}</p>}
            <p>{(lang === 'zh' ? chineseHour : formatHour)(hour)}</p>
            {season === 'live' && <p>{t.termNow(t.terms[termOf(city).index])}</p>}
            {weatherText && <p>{weatherText}</p>}
          </div>
          <div aria-hidden className={`mt-1.5 grid grid-flow-col items-start gap-2 [text-shadow:none] short:hidden ${city.name.length > 5 ? 'max-md:hidden' : ''}`}>
            {seals.map((text, i) => (
              <span key={i} className={`rounded-[3px] bg-accent px-[3px] py-[5px] text-[17px] leading-[1.1] text-on-accent ${text.length > 2 ? 'h-[2.8em]' : ''}`}>
                {text}
              </span>
            ))}
          </div>
        </header>}

        {!unrolled && !riding && !hanging && <nav aria-label={t.tools} className="absolute top-6 left-6 flex gap-1 rounded-sm bg-surface/88 p-1.5 max-md:top-3 max-md:left-3 max-md:max-w-[calc(100%-8.5rem)] max-md:flex-wrap max-md:gap-0 max-md:p-1 max-md:text-sm short:top-2 short:max-w-[calc(100%-10.5rem)] short:flex-wrap short:lang-en:max-w-[calc(100%-13rem)] short:lang-en:*:px-1.5! short:lang-en:*:text-[13px]!">
          <button className="chip" aria-pressed={panel === 'cities'} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle('cities')}>
            {t.cities}
          </button>
          <button className="chip" aria-pressed={panel === 'info'} onClick={() => toggle('info')}>
            {t.info}
          </button>
          <button className="chip max-md:hidden disabled:opacity-45" disabled={gazing} aria-pressed={turning} onClick={() => setTurning((on) => !on)}>
            {t.orbit}
          </button>
          <button className="chip" aria-pressed={touring} title={t.tourHint(TOUR_INTERVAL / 1000)} onClick={() => setTouring((on) => !on)}>
            {t.tour}
          </button>
          <button
            className="chip disabled:opacity-45"
            disabled={!drawable}
            aria-pressed={bare !== null}
            title={t.landHint}
            onClick={() => {
              stage?.finish()
              const next = bare === null ? 1 : null
              setBare(next)
              stage?.reveal(next ?? 0, calm() ? 1 : 4500)
            }}
          >
            {t.land}
          </button>
          <button className="chip disabled:opacity-45" disabled={!drawable} aria-pressed={gazing} title={t.starsHint} onClick={() => gaze(!gazing)}>
            {t.stars}
          </button>
          <button className="chip disabled:opacity-45" disabled={!drawable} title={t.rideHint} onClick={() => fly(true)}>
            {t.ride}
          </button>
          <button className="chip disabled:opacity-45" disabled={!drawable} title={t.hangHint} onClick={() => hang(true)}>
            {t.hang}
          </button>
          <button
            className="chip disabled:opacity-45"
            disabled={!drawable}
            title={t.handscrollHint}
            onClick={() => {
              if (gazing) giveBack()
              setGazing(false)
              stage?.gaze(false)
              setTurning(false)
              setTouring(false)
              setPanel(null)
              setFailed(null) // 展开以后不能再换城
              stage?.finish()
              setBrush(null)
              setUnrolled(true)
            }}
          >
            {t.handscroll}
          </button>
          <button
            className="chip"
            aria-pressed={sounding}
            title={t.soundHint}
            onClick={() => {
              const studio = openStudio()
              ambience.current ??= new Ambience(studio)
              setSounding((on) => !on)
            }}
          >
            {t.sound}
          </button>
          {sounding && <Volume className="mx-2 h-7 w-24 self-center max-md:mx-1 max-md:w-16" />}
          <button className="chip disabled:opacity-45" disabled={!drawable} onClick={() => setPanel('poster')}>
            {t.frame}
          </button>
          <button
            className="chip"
            lang={lang === 'zh' ? 'en' : 'zh-CN'}
            aria-label={t.switchLabel}
            title={t.switchLabel}
            onClick={() => {
              const next = lang === 'zh' ? 'en' : 'zh'
              setLang(next)
              rememberLang(next)
            }}
          >
            {t.switchTo}
          </button>
        </nav>}

        {panel === 'info' && (
          <div className="pointer-events-none absolute top-20 bottom-40 left-6 z-10 w-80 *:pointer-events-auto max-md:inset-x-3 max-md:top-24 max-md:bottom-10 max-md:w-auto short:top-2 short:bottom-2">
            <InfoPanel city={city} weather={weather} article={article} stats={stats} drawing={loading !== null} onClose={() => setPanel(null)} onCheck={openCheck} />
          </div>
        )}
        {panel === 'check' && stage && !loading && stats && brush !== 'drawing' && (
          <div className="pointer-events-none absolute top-20 bottom-40 left-6 z-10 w-80 *:pointer-events-auto max-md:inset-x-3 max-md:top-24 max-md:bottom-10 max-md:w-auto short:top-2 short:bottom-2">
            <CheckPanel stage={stage} onClose={() => setPanel(null)} />
          </div>
        )}
        {choosing && (
          <div className="pointer-events-none absolute top-16 bottom-40 left-6 z-30 w-80 *:pointer-events-auto max-md:inset-x-3 max-md:w-auto short:top-12 short:bottom-2">
            <CityPicker
              onSelect={(next) => String(next.center) !== String(city.center) && setPair({ city: next, round: 0, stage: null, stats: null, failed: false })}
              onClose={() => {
                setChoosing(false)
                document.querySelector<HTMLElement>('.picture[tabindex]')?.focus({ preventScroll: true })
              }}
            />
          </div>
        )}
        {panel === 'cities' && (
          <div className="pointer-events-none absolute top-20 bottom-40 left-6 z-20 w-80 *:pointer-events-auto max-md:inset-x-3 max-md:top-24 max-md:w-auto short:top-2 short:bottom-2">
            <CityPicker
              onSelect={(next) => {
                setTouring(false) // 否则稍后会被巡游带走
                visit(next)
              }}
              onClose={() => {
                setPanel(null)
                heading.current?.focus({ preventScroll: true })
              }}
            />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-4 bottom-8 grid grid-cols-[minmax(0,1fr)] justify-items-center gap-2.5 *:pointer-events-auto max-md:inset-x-2 max-md:bottom-12 short:bottom-6">
          <div ref={setSlot} className="contents" />
          {(broken || (failed && !(hanging && stats))) && (
            <p role="alert" className="panel flex items-center gap-3 py-2 pr-2 pl-4">
              {broken ? t[broken] : t.loadFailed(cityName(failed!, lang))}
              <button className="chip bg-accent text-on-accent" onClick={() => (broken ? location.reload() : visit(failed!))}>
                {broken ? t.reload : t.retry}
              </button>
            </p>
          )}
          {pair?.failed && (
            <p role="alert" className="panel flex items-center gap-3 py-2 pr-2 pl-4">
              {t.loadFailed(cityName(pair.city, lang))}
              <button className="chip bg-accent text-on-accent" onClick={() => setPair({ ...pair, round: pair.round + 1, failed: false })}>
                {t.retry}
              </button>
            </p>
          )}
          {pair && !pair.failed && !pair.stage && (
            <p role="status" className="panel px-4 py-2">
              {t.drawing(cityName(pair.city, lang))}
            </p>
          )}
          {loading && !hanging && (
            <p role="status" className="panel px-4 py-2">
              {t.drawing(cityName(loading, lang))}
            </p>
          )}
          {brush === 'drawing' && !loading && !hanging && (
            <p className="panel flex items-center gap-2 py-1.5 pr-1.5 pl-4">
              <span role="status">{t.drawing(place)}</span>
              <button className="chip" onClick={() => stage?.hurry()}>
                {t.skip}
              </button>
            </p>
          )}
          {bare !== null && !unrolled && !hanging && (
            <label className="panel flex w-full max-w-md items-center gap-3 px-4 py-2">
              {t.buildingsShown}
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={bare}
                aria-label={t.landLabel}
                className="h-7 min-w-0 flex-1 accent-accent"
                onChange={(e) => {
                  const value = Number(e.target.value)
                  setBare(value)
                  stage?.reveal(value, 600)
                }}
              />
              {t.landShown}
            </label>
          )}
          {unrolled && (sounding || listening) && (
            <label className="panel flex w-full max-w-xs items-center gap-3 px-4 py-1.5 md:hidden">
              {t.volume}
              <Volume className="h-7 flex-1" />
            </label>
          )}
          {!hanging && (!riding || painting) && <Controls
            city={city}
            style={style}
            onStyle={(next: Style) => next !== style && dissolve(() => setStyle(next))}
            sky={sky}
            onSky={setSky}
            season={season}
            onSeason={(next) => next !== season && dissolve(() => setSeason(next))}
            show={show}
            onShow={(next) => {
              const today = festivalOf(city.tz)
              const hidden = sunAt(city, hour).altitude > -5 // 天亮着看不见，直接入夜
              const wanted = next ?? (hidden ? show : null)
              setFestive(wanted === today ? 'live' : wanted) // 和节日一致就交还给日历，过完节自己停
              if (wanted && hidden) pickMoment(moments.find((m) => m.id === 'night')!)
            }}
            moments={moments}
            moment={typeof chosen === 'number' ? null : (chosen ?? 'live')}
            onMoment={pickMoment}
            hour={hour}
            onHour={setChosen}
          />}
        </div>

        <p className={`${hanging ? `opacity-60 ${framed ? 'm-[7vmin]' : ''}` : ''} absolute right-2 bottom-1.5 max-w-full bg-surface/75 short:max-w-[calc(100%-1rem)] short:truncate px-1.5 py-px text-right text-[11px] leading-snug max-md:left-2 max-md:text-[10px] [&_a]:underline`}>
          <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>{' '}
          <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>{' '}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">{t.terrain} Terrain Tiles</a>{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{t.weather} Open-Meteo</a>{' '}
          {starry && <a href="https://github.com/Stellarium/stellarium-skycultures/tree/master/chinese" target="_blank" rel="noreferrer">{t.stars} Stellarium</a>}{' '}
          {starry && <a href="https://codeberg.org/astronexus/hyg" target="_blank" rel="noreferrer">HYG</a>}{' '}
          {estimated > 0 && t.estimatedShare(Math.round(estimated * 100))}
        </p>

        {panel === 'poster' && stage && (
          <PosterDialog
            stage={stage}
            onClose={() => setPanel(null)}
            data={poster()}
            signet={signet}
            onSignet={setSignet}
            housed={stage.housed}
          />
        )}
      </div>
    </LangContext>
  )
}
