import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { City } from '../data/cities'
import { useText } from '../i18n'
import type { Season } from '../scene/season'
import { daylight, formatHour, period, sunAt } from '../scene/sun'

const NIGHT = 'rgb(0 0 0 / 0.13)' // 压暗而不掺字色，字是金色时也分得清昼夜
const RING: Season[] = ['winter', 'spring', 'summer', 'autumn'] // 冬在子，春在卯，夏在午，秋在酉
const STEPS: Record<string, number> = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 2, PageDown: -2 }

/** 盘上 hour 点、离中心 r 的位置：午在上，子在下，顺时针走 */
function at(hour: number, r: number): [x: number, y: number] {
  const angle = (hour / 24) * 2 * Math.PI + Math.PI / 2
  return [Math.cos(angle) * r, Math.sin(angle) * r]
}
/** 从 a 点到 b 点的一段环 */
function sector(a: number, b: number, inner: number, outer: number) {
  const [p, q, r, s] = [at(a, outer), at(b, outer), at(b, inner), at(a, inner)].map((v) => v.map((n) => n.toFixed(2)).join(' '))
  const big = b - a > 12 ? 1 : 0
  return `M${p}A${outer} ${outer} 0 ${big} 1 ${q}L${r}A${inner} ${inner} 0 ${big} 0 ${s}Z`
}

/** 今天的白天从几点到几点；极昼极夜时整圈都是一样的 */
function useDay(city: City) {
  const today = new Date().toDateString()
  return useMemo(() => {
    const sun = daylight(city)
    if (!sun) return sunAt(city, 12).altitude > 0 ? ('day' as const) : ('night' as const)
    const length = Math.min(23.9, Math.max(0.1, sun.sunset - sun.sunrise))
    return { rise: sun.sunrise, set: sun.sunrise + length }
  }, [city, today])
}
type Day = ReturnType<typeof useDay>

function bright(day: Day, hour: number) {
  if (typeof day === 'string') return day === 'day'
  return (hour - day.rise + 48) % 24 < day.set - day.rise
}

/** 白天是日，夜里是月 */
function Orb({ day, hour, orbit, r }: { day: Day; hour: number; orbit: number; r: number }) {
  const [x, y] = at(hour, orbit)
  return bright(day, hour) ? (
    <circle cx={x} cy={y} r={r} fill="var(--accent)" />
  ) : (
    <path d={`M${x - r * 0.2} ${y - r}a${r} ${r} 0 1 0 ${r * 1.15} ${r * 1.35}a${r * 0.85} ${r * 0.85} 0 0 1 ${-r * 1.15} ${-r * 1.35}z`} fill="var(--ink)" />
  )
}

/** 案头上的小时辰盘 */
export function MiniDial({ city, hour }: { city: City; hour: number }) {
  const day = useDay(city)
  const shade = 'color-mix(in srgb, var(--ink) 26%, transparent)'
  return (
    <svg aria-hidden viewBox="-20 -20 40 40" className="size-9 shrink-0">
      {typeof day !== 'string' ? <path d={sector(day.set, day.rise + 24, 0.01, 19)} fill={shade} /> : day === 'night' && <circle r="19" fill={shade} />}
      <circle r="19" fill="none" stroke="var(--ink)" strokeOpacity=".5" />
      <Orb day={day} hour={hour} orbit={13} r={4.6} />
    </svg>
  )
}

interface Props {
  city: City
  hour: number
  onHour: (hour: number) => void
  season: Season
  onSeason: (season: Season) => void
}

/** 时辰盘：拖着日月走一圈是一天，外圈换季节 */
export default function Dial({ city, hour, onHour, season, onSeason }: Props) {
  const { lang, t } = useText()
  const zh = lang === 'zh'
  const day = useDay(city)
  const dragging = useRef(false)

  function turn(e: PointerEvent<SVGSVGElement>, start = false) {
    const box = e.currentTarget.getBoundingClientRect()
    const [x, y] = [((e.clientX - box.left) / box.width) * 300 - 150, ((e.clientY - box.top) / box.height) * 300 - 150]
    if (start && (Math.hypot(x, y) < 45 || Math.hypot(x, y) > 120)) return // 点在正中分不清方向
    dragging.current = true
    const angle = (Math.atan2(y, x) - Math.PI / 2) / (2 * Math.PI)
    onHour((Math.round((angle + 2) * 24 * 12) / 12) % 24) // 五分钟一格
  }
  function press(e: KeyboardEvent) {
    const step = STEPS[e.key]
    if (!step) return
    e.preventDefault()
    onHour((hour + step + 24) % 24)
  }
  const choose = (id: Season) => onSeason(id === season ? 'live' : id)

  return (
    <svg
      viewBox="-150 -150 300 300"
      className="block size-75 shrink-0 cursor-grab touch-none select-none active:cursor-grabbing max-md:size-[min(18.75rem,76vw)] short:size-56!"
      onPointerDown={(e) => {
        if (e.button || (e.target as Element).closest('[role=button]')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        turn(e, true)
      }}
      onPointerMove={(e) => dragging.current && turn(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <g role="group" aria-label={t.season}>
        {RING.map((id, i) => {
          const on = id === season
          const [x, y] = at(i * 6, 134)
          return (
            <g
              key={id}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              className="group cursor-pointer outline-none"
              onClick={() => choose(id)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                choose(id)
              }}
            >
              <path
                d={sector(i * 6 - 2.9, i * 6 + 2.9, 121, 147)}
                className="group-hover:opacity-80 group-focus-visible:stroke-accent group-focus-visible:stroke-3"
                fill={on ? 'var(--accent)' : 'color-mix(in srgb, var(--ink) 10%, transparent)'}
              />
              <text
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={zh ? 15 : 12}
                fill={on ? 'var(--on-accent)' : 'var(--ink)'}
                transform={!zh && i % 2 ? `rotate(${i === 1 ? -90 : 90} ${x} ${y})` : undefined}
              >
                {t.seasons[id]}
              </text>
            </g>
          )
        })}
      </g>
      <g aria-hidden>
        {typeof day === 'string' ? (
          <circle r="89.5" fill="none" strokeWidth="55" stroke={day === 'night' ? NIGHT : 'color-mix(in srgb, var(--accent) 9%, transparent)'} />
        ) : (
          <>
            <path d={sector(day.set, day.rise + 24, 62, 117)} fill={NIGHT} />
            <path d={sector(day.rise, day.set, 62, 117)} fill="color-mix(in srgb, var(--accent) 9%, transparent)" />
          </>
        )}
        {Array.from({ length: 24 }, (_, h) => {
          const [[a, b], [c, d]] = [at(h, 117), at(h, h % 2 ? 111 : 113.5)]
          return <path key={h} d={`M${a} ${b}L${c} ${d}`} stroke="var(--ink)" strokeOpacity={h % 2 ? 0.8 : 0.35} />
        })}
        {Array.from({ length: 12 }, (_, i) => {
          const [x, y] = at(i * 2, 101)
          return (
            <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={zh ? 15 : 12} fill="var(--ink)">
              {zh ? period(i * 2)[0] : i * 2}
            </text>
          )
        })}
        <circle r="77" fill="none" stroke="var(--ink)" strokeOpacity=".3" strokeDasharray="1 4" />
        <text y={-8} textAnchor="middle" fontSize="27" fill="var(--ink)">
          {zh ? period(hour) : formatHour(hour)}
        </text>
        <text y={19} textAnchor="middle" fontSize="15" className="fill-sub">
          {zh ? formatHour(hour) : bright(day, hour) ? t.day : t.night}
        </text>
      </g>
      <g
        role="slider"
        tabIndex={0}
        aria-label={t.localTime}
        aria-valuemin={0}
        aria-valuemax={24}
        aria-valuenow={Number(hour.toFixed(2))}
        aria-valuetext={formatHour(hour)}
        className="group outline-none"
        onKeyDown={press}
      >
        <circle cx={at(hour, 77)[0]} cy={at(hour, 77)[1]} r="16" fill="transparent" strokeWidth="2" className="group-focus-visible:stroke-accent" />
        <Orb day={day} hour={hour} orbit={77} r={11} />
      </g>
    </svg>
  )
}
