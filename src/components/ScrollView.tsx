import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useText } from '../i18n'
import type { PosterData } from '../poster/data'
import { drawHead, drawTail, makeHandscroll } from '../poster/handscroll'
import { loadFonts } from '../poster/templates'
import { HALF, HEAD, TAIL, TALL, type Handscroll } from '../scene/handscroll'
import type { Stage } from '../scene/stage'

const OPENING = 2600

interface Props {
  stage: Stage
  data: PosterData
  sheet: RefObject<HTMLDivElement | null> // 画心和绫裱，展开时逐渐露出
  onClose: () => void
}

/** 横向长卷：画面由 stage 实时渲染，这里管引首、拖尾、拖动和导出 */
export default function ScrollView({ stage, data, sheet, onClose }: Props) {
  const { t } = useText()
  const desk = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLCanvasElement>(null)
  const tail = useRef<HTMLCanvasElement>(null)
  const roller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLInputElement>(null)
  const drag = useRef<{ x: number; time: number; speed: number } | null>(null)
  const [height, setHeight] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [saving, setSaving] = useState<'idle' | 'busy' | 'failed'>('idle')
  const metre = height / TALL // 一米在屏幕上是多少像素

  useLayoutEffect(() => {
    const measure = () => setHeight(desk.current!.clientHeight)
    const observer = new ResizeObserver(measure)
    observer.observe(desk.current!)
    measure()
    stage.unroll(true)
    desk.current!.focus({ preventScroll: true })
    return () => {
      observer.disconnect()
      stage.unroll(false)
    }
  }, [stage])

  useLayoutEffect(() => {
    const place = (scroll: Handscroll) => {
      const x = (m: number) => (m - scroll.at) * metre + desk.current!.clientWidth / 2
      head.current!.style.transform = `translateX(${x(HALF)}px)`
      tail.current!.style.transform = `translateX(${x(-HALF - TAIL)}px)`
      const [min, max] = scroll.range
      if (track.current && document.activeElement !== track.current) track.current.value = String(max > min ? (max - scroll.at) / (max - min) : 0)
      setPlaying(scroll.playing)
    }
    stage.onScroll = place
    if (stage.scroll) place(stage.scroll)
    return () => {
      stage.onScroll = null
    }
  }, [stage, metre])

  // 引首和拖尾
  const written = JSON.stringify(data)
  useEffect(() => {
    if (!height) return
    let current = true
    loadFonts(data).then(() => {
      if (!current) return
      const ratio = Math.min(devicePixelRatio, 2)
      for (const [canvas, width, draw] of [[head.current!, HEAD * metre, drawHead], [tail.current!, TAIL * metre, drawTail]] as const) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
        draw(canvas.getContext('2d')!, data, height * ratio)
      }
    })
    return () => {
      current = false
    }
  }, [height, written])

  // 卷轴自右向左展开，展开后慢慢往前走
  useEffect(() => {
    const play = () => {
      if (stage.scroll && !drag.current) stage.scroll.playing = true
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timing: KeyframeAnimationOptions = { duration: OPENING, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'backwards' }
    const running = [
      ...[sheet, desk].map((e) => e.current!.animate({ clipPath: ['inset(-30px 0 -30px 94%)', 'inset(-30px 0 -30px 0%)'] }, timing)),
      roller.current!.animate({ left: ['94%', '-3rem'] }, timing),
    ]
    const timer = setTimeout(play, OPENING + 900)
    return () => {
      running.forEach((a) => a.cancel())
      clearTimeout(timer)
    }
  }, [])

  const { scroll } = stage
  /** 向左展开 pixels 像素 */
  function advance(pixels: number) {
    const { scroll } = stage
    if (!scroll) return
    scroll.playing = false
    scroll.moveTo(scroll.at - pixels / metre)
    stage.wake()
  }

  // 滚轮要能阻止网页默认的前进后退，得用非被动监听
  useEffect(() => {
    const element = desk.current!
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      e.preventDefault()
      const unit = e.deltaMode ? 30 : 1
      advance((e.deltaY - e.deltaX) * unit)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [stage, metre])

  function onPointerMove(e: PointerEvent) {
    const last = drag.current
    if (!last || !stage.scroll) return
    const [dx, dt] = [e.clientX - last.x, Math.max(1, e.timeStamp - last.time)]
    advance(dx)
    drag.current = { x: e.clientX, time: e.timeStamp, speed: last.speed * 0.6 + (dx / dt) * 1000 * 0.4 }
  }
  function release(e: PointerEvent) {
    const last = drag.current
    drag.current = null
    // 停住再松手就不滑
    if (last && stage.scroll && e.timeStamp - last.time < 80) stage.scroll.speed = -last.speed / metre
  }

  async function save() {
    setSaving('busy')
    await new Promise((done) => setTimeout(done, 60)) // 先让按钮上的字换过来
    try {
      const url = URL.createObjectURL(await makeHandscroll(stage, data, stage.modest ? 900 : 1500))
      const link = document.createElement('a')
      link.href = url
      link.download = `${data.place}-${t.handscroll}.jpg`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setSaving('idle')
    } catch (e) {
      console.error(e)
      setSaving('failed')
    }
  }

  return (
    <>
      <div
        ref={desk}
        tabIndex={0}
        role="group"
        aria-label={t.handscrollLabel(data.place)}
        className="picture z-10 cursor-grab touch-none overflow-hidden outline-none select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, time: e.timeStamp, speed: 0 }
          if (stage.scroll) Object.assign(stage.scroll, { speed: 0, playing: false })
        }}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(e) => {
          const step = { ArrowLeft: 1, ArrowRight: -1, PageDown: 5, PageUp: -5 }[e.key]
          if (step && scroll) {
            e.preventDefault()
            advance(step * 90)
          } else if (e.key === 'Escape') onClose()
        }}
      >
        <canvas ref={head} aria-hidden className="absolute top-0 left-0 h-full" style={{ width: HEAD * metre }} />
        <canvas ref={tail} aria-hidden className="absolute top-0 left-0 h-full" style={{ width: TAIL * metre }} />
      </div>
      <div ref={roller} aria-hidden className="roller" />

      <nav aria-label={t.handscroll} className="absolute top-3 left-6 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-sm bg-surface/88 p-1 max-md:left-3 max-md:text-sm short:top-1">
        <button className="chip" onClick={onClose}>
          {t.rollUp}
        </button>
        <button
          className="chip"
          aria-pressed={playing}
          onClick={() => {
            const { scroll } = stage
            if (!scroll) return
            if (!scroll.playing && scroll.at <= scroll.range[0] + 1) scroll.moveTo(scroll.range[1]) // 已经到头，从卷首重来
            scroll.playing = !scroll.playing
            setPlaying(scroll.playing)
          }}
        >
          {t.unrollSlowly}
        </button>
        <button className="chip disabled:opacity-45" disabled={saving === 'busy'} onClick={save}>
          {saving === 'busy' ? t.framing : saving === 'failed' ? t.frameFailed : t.saveScroll}
        </button>
        <input
          ref={track}
          type="range"
          dir="rtl"
          min={0}
          max={1}
          step={0.001}
          defaultValue={0}
          aria-label={t.scrollPosition}
          className="mx-2 w-48 min-w-0 shrink accent-accent max-md:w-24"
          onChange={(e) => {
            const { scroll } = stage
            if (!scroll) return
            const [min, max] = scroll.range
            scroll.playing = false
            scroll.moveTo(max - Number(e.target.value) * (max - min))
            stage.wake()
          }}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
      </nav>
    </>
  )
}
