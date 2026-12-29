import { useMemo, type CSSProperties } from 'react'
import type { City } from '../data/cities'
import { skyColor } from '../map/sky'
import { daylight, formatHour, sunAt } from '../map/sun'
import type { ThemeId } from '../map/themes'

interface Props {
  city: City
  themeId: ThemeId
  hour: number
  live: boolean
  onHour: (hour: number) => void
  onLive: () => void
}

// 滑块圆心在两端各内缩 12px
const at = (hour: number) => `calc(12px + (100% - 24px) * ${hour / 24})`

export default function TimeRuler({ city, themeId, hour, live, onHour, onLive }: Props) {
  const today = new Date().toDateString()
  const { day, gradient } = useMemo(() => {
    const stops = Array.from({ length: 49 }, (_, i) => `${skyColor(sunAt(city, i / 2).altitude)} ${at(i / 2)}`)
    return { day: daylight(city), gradient: `linear-gradient(to right, ${stops.join()})` }
  }, [city, today])
  const { altitude } = sunAt(city, hour)
  const neon = themeId === 'neon'
  // 高纬度夏季的日落可能在次日凌晨，画在当天的刻度上
  const marks = day ? [['日出', day.sunrise] as const, ['日落', day.sunset] as const] : []

  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline gap-3">
        <span className="text-2xl leading-none font-medium tracking-tight tabular-nums short:text-base">{formatHour(hour)}</span>
        <span className="truncate text-xs text-sub">
          {neon ? '霓虹固定为夜景' : themeId === 'clay' && altitude < 0 ? '白模在夜间使用棚拍光' : `太阳高度 ${altitude.toFixed(0)}°`}
        </span>
        <button
          aria-pressed={live}
          onClick={onLive}
          className="ml-auto shrink-0 rounded-full bg-fill px-3 py-1.5 text-xs text-sub hover:text-text aria-pressed:text-text"
        >
          {live ? '当地此刻' : '回到此刻'}
        </button>
      </div>
      <div className="relative mt-2 h-6 short:mt-1" style={{ '--sky': skyColor(altitude) } as CSSProperties}>
        <div aria-hidden className="absolute inset-x-0 top-1.5 h-3 rounded-full" style={{ background: gradient }} />
        <input
          type="range"
          min={0}
          max={24}
          step={live ? 'any' : 0.25}
          value={hour}
          disabled={neon}
          onChange={(e) => onHour(Math.min(23.75, Math.round(Number(e.target.value) * 4) / 4))}
          aria-label="当地时间"
          aria-valuetext={formatHour(hour)}
          className="sky-slider absolute inset-0 h-6 w-full"
        />
      </div>
      <div className="relative mt-1 h-4 text-[11px] leading-4 text-sub tabular-nums short:hidden">
        {marks.map(([name, h]) => (
          <span key={name} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `clamp(32px, ${at(h % 24)}, 100% - 32px)` }}>
            {name} {formatHour(h)}
          </span>
        ))}
      </div>
    </div>
  )
}
