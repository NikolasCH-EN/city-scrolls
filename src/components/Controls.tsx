import type { City } from '../data/cities'
import { cityName, useText } from '../i18n'
import { SHOWS, type Show } from '../scene/festival'
import { SKIES, type Sky } from '../scene/look'
import { SEASONS, type Season } from '../scene/season'
import { STYLES, type Style } from '../scene/styles'
import { formatHour } from '../scene/sun'
import type { Moment } from '../scene/views'

interface Props {
  city: City
  style: Style
  onStyle: (style: Style) => void
  sky: Sky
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

export default function Controls({ city, style, onStyle, sky, onSky, season, onSeason, show, onShow, moments, moment, onMoment, hour, onHour }: Props) {
  const { lang, t } = useText()
  const place = cityName(city, lang)
  return (
    <section
      aria-label={t.controls}
      className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-5 gap-y-1.5 rounded-sm bg-surface/88 px-4 py-2.5 lang-en:max-w-6xl max-md:justify-center max-md:px-2 max-md:text-sm short:flex-nowrap short:justify-start short:overflow-x-auto short:py-1"
    >
      <div role="group" aria-label={t.style} className="flex shrink-0 gap-1 max-md:shrink max-md:flex-wrap max-md:justify-center max-md:gap-0">
        {STYLES.map((s) => {
          const { mist, green, blue } = s.tints.noon
          return (
            <button key={s.id} className="chip flex items-center gap-1.5 max-md:px-1.5! max-md:lang-en:px-1! max-md:lang-en:text-xs!" aria-pressed={s === style} onClick={() => onStyle(s)}>
              <span
                aria-hidden
                className="size-3.5 rounded-full ring-1 ring-current/45 max-md:lang-en:hidden"
                style={{ background: `linear-gradient(135deg, ${mist}, ${green}, ${blue})` }}
              />
              {t.styles[s.id]}
            </button>
          )
        })}
      </div>
      <div role="group" aria-label={t.sky} className="flex shrink-0 gap-1">
        {SKIES.map((id) => (
          <button key={id} className="chip" aria-pressed={id === sky} onClick={() => onSky(id)} title={id === 'live' ? t.skyHint(place) : undefined}>
            {t.skies[id]}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t.moment} className="flex shrink-0 gap-1">
        <button className="chip" aria-pressed={moment === 'live'} onClick={() => onMoment(null)} title={t.momentHint(place)}>
          {t.moments.live}
        </button>
        {moments.map((m) => (
          <button key={m.id} className="chip" aria-pressed={m.id === moment} onClick={() => onMoment(m)}>
            {t.moments[m.id]}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t.season} className="flex shrink-0 gap-1">
        {SEASONS.map((id) => (
          <button key={id} className="chip" aria-pressed={id === season} onClick={() => onSeason(id)} title={id === 'live' ? t.seasonHint(place) : undefined}>
            {t.seasons[id]}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t.festival} className="flex shrink-0 gap-1">
        {SHOWS.map((id) => (
          <button key={id} className="chip" aria-pressed={id === show} title={t.showHints[id]} onClick={() => onShow(id === show ? null : id)}>
            {t.shows[id]}
          </button>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={23.95}
        step={0.05}
        value={hour}
        onChange={(e) => onHour(Number(e.target.value))}
        aria-label={t.localTime}
        aria-valuetext={formatHour(hour)}
        className="h-7 min-w-24 flex-1 accent-accent max-md:basis-4/5"
      />
    </section>
  )
}
