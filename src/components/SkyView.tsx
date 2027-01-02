import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useText } from '../i18n'
import type { SkyMap, Star } from '../scene/sky'
import type { Stage } from '../scene/stage'

// 二十八宿之外，优先写上名字的星官；其余的要有四颗星以上，而且写得下
const FAMOUS = ['北斗', '织女', '河鼓', '天津', '勾陈', '天狼', '老人', '大角', '轩辕', '五车', '弧矢', '北落师门', '三台', '五帝座', '贯索', '王良', '文昌', '南门', '十字架', '水委', '天船']
const REACH = 26 // 点在离星多近才算点中（像素）

interface Props {
  stage: Stage
  slot: HTMLElement | null // 窄屏上说明放在控制栏上面，别处放不下
  onClose: () => void
}
interface Chosen {
  star: Star
  group: number
}

/** 观星：拖动转头，点一颗星看名字。星和连线由 stage 画，这里管星名和操作 */
export default function SkyView({ stage, slot, onClose }: Props) {
  const { lang, t } = useText()
  const [map, setMap] = useState<SkyMap | null>(stage.heavens.map)
  const [failed, setFailed] = useState(false)
  const [round, setRound] = useState(0)
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [sky, setSky] = useState(stage.sky)
  const pad = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLDivElement>(null)
  const compass = useRef<HTMLSpanElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const travelled = useRef(0)
  const leave = useRef(onClose)
  leave.current = onClose

  useEffect(() => {
    let current = true
    setFailed(false)
    stage.heavens.load().then(
      (loaded) => current && setMap(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [stage, round])

  useEffect(() => pad.current?.focus({ preventScroll: true }), [])
  // 点过别的按钮以后，焦点不在星空上，键盘照样能用
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || document.querySelector('dialog[open]') || (e.target as HTMLElement).matches?.('input, [role=option], [role=listbox]')) return
      const turns: Record<string, [number, number]> = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }
      if (turns[e.key]) stage.turnSky(...turns[e.key])
      else if (e.key === '+' || e.key === '=') stage.zoomSky(0.85)
      else if (e.key === '-') stage.zoomSky(1.18)
      else if (e.key === 'Escape') leave.current()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [stage])
  useEffect(() => {
    stage.pick(chosen?.group ?? -1)
  }, [stage, chosen])
  useEffect(() => () => stage.pick(-1), [stage])

  // 星名每帧跟着天转；挤在一起时先写日月五星，再写二十八宿和有名的星官
  useEffect(() => {
    const list: { element: HTMLSpanElement; at: () => Star['at']; horizontal: boolean; size?: [number, number] }[] = []
    const box = names.current!
    const write = (text: string, tone: string, at: () => Star['at'], horizontal = false) => {
      const element = document.createElement('span')
      element.textContent = text
      element.className = `star-name ${tone}`
      box.append(element)
      list.push({ element, at, horizontal })
    }
    stage.heavens.planets.forEach((planet, i) => write(lang === 'zh' ? planet.zh.split(' · ')[0] : planet.en, 'planet', () => stage.heavens.planets[i].at))
    write(lang === 'zh' ? '月' : 'Moon', 'planet', () => stage.moon, true)
    if (map) {
      const rank = (g: { mansion: number; zh: string; members: number[] }) => (g.mansion >= 0 ? 1000 : FAMOUS.includes(g.zh) ? 500 : g.members.length)
      const known = map.groups.map((g) => ({ ...g, members: [...new Set(g.lines.flat())] })).filter((g) => rank(g) >= 4)
      for (const { members, ...g } of known.sort((a, b) => rank(b) - rank(a))) {
        const middle = members.reduce((sum, i) => sum.add(map.stars[i].at), map.stars[members[0]].at.clone().set(0, 0, 0)).normalize()
        write(lang === 'zh' ? g.zh : g.en, g.mansion >= 0 ? 'chief' : '', () => middle)
      }
    }

    stage.onSky = () => {
      const taken: [number, number, number, number][] = []
      const starry = stage.sky === 'starry'
      setSky(stage.sky)
      for (const item of list) {
        const { element } = item
        const spot = stage.locateSky(item.at(), item.horizontal)
        const [w, h] = (item.size ??= [element.offsetWidth, element.offsetHeight])
        let shown = spot !== null && spot.up > 0.1 && spot.x > -40 && spot.x < box.clientWidth + 40 && spot.y > -20 && spot.y < box.clientHeight && starry
        if (spot && shown) {
          const [x, y] = [spot.x + 12, spot.y - h / 2]
          shown = !taken.some(([a, b, c, d]) => x < c && x + w > a && y < d && y + h > b)
          if (shown) taken.push([x - 6, y - 6, x + w + 6, y + h + 6])
          element.style.transform = `translate(${x}px, ${y}px)`
        }
        element.style.opacity = shown ? '1' : '0'
      }
      const facing = stage.facing
      if (facing && compass.current) compass.current.textContent = t.facing(Math.round(facing.azimuth / 45) % 8, Math.round(facing.pitch))
      const mark = chosen && stage.locateSky(chosen.star.at)
      if (ring.current) {
        ring.current.style.opacity = starry && mark && mark.up > 0 ? '1' : '0'
        if (mark) ring.current.style.transform = `translate(${mark.x - 14}px, ${mark.y - 14}px)`
      }
    }
    stage.wake()
    return () => {
      stage.onSky = null
      box.replaceChildren()
    }
  }, [stage, map, lang, chosen])

  /** 离点的地方最近的一颗有名字的星，亮星优先 */
  function find(x: number, y: number): Chosen | null {
    if (!map || stage.sky !== 'starry') return null
    let best: { star: Star; index: number; far: number } | null = null
    const consider = (star: Star, index: number) => {
      const spot = stage.locateSky(star.at)
      if (!spot || spot.up < 0.02) return
      const far = Math.hypot(spot.x - x, spot.y - y)
      if (far < REACH && (!best || far + star.magnitude * 2 < best.far)) best = { star, index, far: far + star.magnitude * 2 }
    }
    map.stars.forEach((star, i) => star.zh && consider(star, i))
    stage.heavens.planets.forEach((planet) => consider(planet, -1))
    if (!best) return null
    const { star, index } = best as { star: Star; index: number }
    return { star, group: index < 0 ? -1 : map.groups.findIndex((g) => g.lines.some((l) => l.includes(index))) }
  }

  const spread = () => {
    const [a, b] = [...touches.current.values()]
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  function move(e: PointerEvent) {
    const from = touches.current.get(e.pointerId)
    if (!from) return
    const before = spread()
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y]
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    travelled.current += Math.hypot(dx, dy)
    if (touches.current.size > 1) stage.zoomSky(before / (spread() || before))
    else stage.turnSky(dx, dy)
  }
  function release(e: PointerEvent) {
    const alone = touches.current.delete(e.pointerId) && touches.current.size === 0
    if (!alone) return
    const box = pad.current!.getBoundingClientRect()
    if (e.type === 'pointerup' && travelled.current < 8) setChosen(find(e.clientX - box.left, e.clientY - box.top))
  }

  const group = chosen && chosen.group >= 0 ? map?.groups[chosen.group] : null
  const title = chosen && (lang === 'zh' ? chosen.star.zh.split(' · ')[0] : chosen.star.proper || chosen.star.en.split(' · ')[0])
  return (
    <>
      <div
        ref={pad}
        tabIndex={0}
        role="application"
        aria-label={t.skyLabel}
        className="absolute inset-0 cursor-grab touch-none outline-none active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          if (touches.current.size === 0) travelled.current = 0
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={(e) => stage.zoomSky(Math.exp(e.deltaY * 0.0011))}
      >
        <div ref={names} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
        <div ref={ring} aria-hidden className="pointer-events-none absolute top-0 left-0 size-7 rounded-full border border-accent opacity-0" />
      </div>
      {slot && createPortal(
      <section aria-label={t.stars} className={`${chosen || failed ? '' : 'chrome'} panel w-64 px-4 py-3 max-md:w-full max-md:max-w-sm max-md:px-3 max-md:py-2 md:fixed md:top-20 md:left-6 short:top-14! short:py-2`}>
        <p className="text-sm text-sub">
          <span ref={compass} />
        </p>
        <div aria-live="polite">
          {chosen ? (
            <>
              <h2 className="mt-1 text-2xl leading-snug">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed">
                {lang === 'zh'
                  ? [chosen.star.zh.split(' · ')[1], chosen.star.proper].filter(Boolean).join(' · ')
                  : [chosen.star.proper && chosen.star.en, chosen.star.zh.split(' · ')[0]].filter(Boolean).join(' · ')}
              </p>
              {group && <p className="mt-1 text-sm leading-relaxed">{group.mansion >= 0 ? t.mansion(group.mansion, group.zh, group.en) : t.asterism(group.zh, group.en)}</p>}
              <p className="mt-1 text-sm text-sub">{t.magnitude(chosen.star.magnitude.toFixed(1))}</p>
            </>
          ) : (
            <p className="mt-1 text-sm leading-relaxed">{failed ? t.skyFailed : sky !== 'starry' ? (sky === 'bright' ? t.skyBright : t.skyVeiled) : map ? t.skyHelp : t.skyLoading}</p>
          )}
        </div>
        {failed && (
          <button className="chip mt-2 mr-1" onClick={() => setRound(round + 1)}>
            {t.retry}
          </button>
        )}
      </section>,
      slot)}
    </>
  )
}
