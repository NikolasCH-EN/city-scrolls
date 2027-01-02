import { useEffect, useRef, useState } from 'react'
import type { City } from '../data/cities'
import { useDismiss } from '../hooks/useDismiss'
import { cityName, useText } from '../i18n'
import { SHOWS, type Show } from '../scene/festival'
import { SKIES, type Sky } from '../scene/look'
import { termOf, type Season } from '../scene/season'
import { STYLES, type Style } from '../scene/styles'
import { chineseHour, formatHour } from '../scene/sun'
import type { Moment } from '../scene/views'
import Card, { cardOf } from './Card'
import Dial, { MiniDial } from './Dial'

interface Props {
  city: City
  covered: boolean // 别的面板打开了
  style: Style
  onStyle: (style: Style) => void
  sky: Sky
  report: string // 实况天气，没取到时为空
  onSky: (sky: Sky) => void
  season: Season
  onSeason: (season: Season) => void
  show: Show | null // 正在放烟花还是天灯
  onShow: (show: Show | null) => void
  moments: Moment[]
  moment: Moment['id'] | 'live' | null // 自己拖出来的钟点为 null
  onMoment: (moment: Moment | null) => void // null 表示回到此刻
  hour: number
  onHour: (hour: number) => void
}

/** 案头：画风、时辰、天气三样，点哪样展开哪样 */
export default function Desk({ city, covered, style, onStyle, sky, report, onSky, season, onSeason, show, onShow, moments, moment, onMoment, hour, onHour }: Props) {
  const { lang, t } = useText()
  const [open, setOpen] = useState<'style' | 'clock' | 'sky' | null>(null)
  const root = useRef<HTMLElement>(null)
  useDismiss(root, open !== null, () => setOpen(null))
  useEffect(() => {
    if (covered) setOpen(null)
  }, [covered])
  const place = cityName(city, lang)
  const item = (name: typeof open) => ({
    'aria-expanded': open === name,
    className: 'desk-item',
    onClick: () => setOpen(open === name ? null : name),
  })

  return (
    <section ref={root} aria-label={t.controls} className="chrome relative flex items-stretch justify-center max-md:w-full">
      <div className="flex gap-0.5 rounded-sm bg-surface/93 p-1.5 max-md:w-full max-md:gap-0 max-md:p-1 short:w-auto! short:p-1">
        <button {...item('style')}>
          <img src={cardOf(style.id)} alt="" className="h-9 w-14.5 rounded-xs object-cover max-md:w-10.5" />
          <span>
            <small>{t.style}</small>
            {t.styles[style.id]}
          </span>
        </button>
        <button {...item('clock')}>
          <MiniDial city={city} hour={hour} />
          <span className="tabular-nums">
            <small>{season === 'live' ? t.terms[termOf(city).index] : t.seasons[season]}</small>
            {(lang === 'zh' ? chineseHour : formatHour)(hour)}
          </span>
        </button>
        <button {...item('sky')}>
          <span className="truncate">
            <small>{t.sky}</small>
            {(sky === 'live' && report) || t.skies[sky]}
          </span>
        </button>
      </div>

      {open === 'style' && (
        <div role="group" aria-label={t.style} className="tray grid grid-cols-[repeat(7,7.75rem)] gap-2.5 max-xl:grid-cols-[repeat(4,7.5rem)] max-md:grid-cols-3 short:grid-cols-[repeat(4,7.25rem)]">
          {STYLES.map((s) => (
            <Card key={s.id} picture={s.id} name={t.styles[s.id]} aria-pressed={s === style} onClick={() => onStyle(s)} />
          ))}
        </div>
      )}
      {open === 'clock' && (
        <div role="group" aria-label={t.moment} className="tray flex items-center gap-5 max-md:flex-col max-md:gap-2.5 short:flex-row">
          <Dial city={city} hour={hour} onHour={onHour} season={season} onSeason={onSeason} />
          <div className="grid w-38 gap-3.5 max-md:w-full max-md:justify-items-center short:w-38">
            <p className="text-[13px] leading-relaxed text-sub max-md:hidden">{t.dialHelp}</p>
            <div className="flex flex-wrap gap-1 max-md:justify-center">
              <button className="chip" aria-pressed={moment === 'live'} onClick={() => onMoment(null)} title={t.momentHint(place)}>
                {t.moments.live}
              </button>
              {moments.map((m) => (
                <button key={m.id} className="chip" aria-pressed={m.id === moment} onClick={() => onMoment(m)}>
                  {t.moments[m.id]}
                </button>
              ))}
              {season !== 'live' && (
                <button className="chip" onClick={() => onSeason('live')} title={t.seasonHint(place)}>
                  {t.seasons.live}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {open === 'sky' && (
        <div className="tray grid gap-2">
          <div role="group" aria-label={t.sky} className="flex flex-wrap gap-1">
            {SKIES.map((id) => (
              <button key={id} className="chip" aria-pressed={id === sky} onClick={() => onSky(id)} title={id === 'live' ? t.skyHint(place) : undefined}>
                {t.skies[id]}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t.festival} className="flex gap-1 border-t border-text/20 pt-2">
            {SHOWS.map((id) => (
              <button key={id} className="chip" aria-pressed={id === show} title={t.showHints[id]} onClick={() => onShow(id === show ? null : id)}>
                {t.shows[id]}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
