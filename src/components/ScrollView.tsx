import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { useText } from '../i18n'
import SignetInput from './SignetInput'
import Volume from './Volume'
import type { Signet } from '../poster/signet'
import type { PosterData } from '../poster/data'
import { drawHead, drawTail, makeHandscroll } from '../poster/handscroll'
import { loadFonts } from '../poster/templates'
import { HALF, HEAD, SPAN, TAIL, TALL, type Handscroll } from '../scene/handscroll'
import type { Stage } from '../scene/stage'
import { play, prepare } from '../sound/guqin'
import { compose, type Note } from '../sound/score'
import { openStudio, type Studio } from '../sound/studio'

const OPENING = 2600
const [STROLL, LISTEN, HURRY] = [75, 52, 150] // 自动展卷每秒多少米；听琴时走慢些，前面一大段没有音符就快步走过
const LATENCY = 0.05 // 琴声统一晚这么多秒，用来补齐每帧之间的误差，节拍才稳

interface Props {
  stage: Stage
  partner: Stage | null // 双城合璧的另一座城
  data: PosterData
  signet: Signet
  onSignet: (signet: Signet) => void
  sheet: RefObject<HTMLDivElement | null> // 画心和绫裱，展开时逐渐露出
  silent: boolean // 楼群隐去以后没有琴声
  onListen: (on: boolean) => void
  sounding: boolean // 环境声开着
  pairing: boolean // 已经选了另一座城
  waiting: boolean // 另一座城还没备好，先不能存图
  onPair: () => void
  onClose: () => void
}

/** 横向长卷：画面由 stage 实时渲染，这里管引首、拖尾、拖动和导出 */
export default function ScrollView({ stage, partner, data, signet, onSignet, sheet, silent, onListen, sounding, pairing, waiting, onPair, onClose }: Props) {
  const { t } = useText()
  const desk = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLCanvasElement>(null)
  const tail = useRef<HTMLCanvasElement>(null)
  const roller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLInputElement>(null)
  const drag = useRef<{ x: number; time: number; speed: number } | null>(null)
  const strings = useRef<HTMLCanvasElement>(null)
  // 听城：studio 不为空就是在弹；head 是上一帧弹到了哪里
  const music = useRef({ studio: null as Studio | null, notes: [] as (Note & { home: Stage })[], ringing: [] as { note: Note & { home: Stage }; start: number }[], head: 0, last: 0 })
  const [listening, setListening] = useState(false)
  const [height, setHeight] = useState(0)
  const [sealing, setSealing] = useState(false) // 正在刻私章
  const tools = useRef<HTMLDivElement>(null)
  useDismiss(tools, sealing, () => setSealing(false))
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
      tail.current!.style.transform = `translateX(${x(-HALF - scroll.extra - TAIL)}px)`
      const [min, max] = scroll.range
      if (track.current && document.activeElement !== track.current) track.current.value = String(max > min ? (max - scroll.at) / (max - min) : 0)
      setPlaying(scroll.playing)
      strum(scroll)
    }
    stage.onScroll = place
    if (stage.scroll) place(stage.scroll)
    return () => {
      stage.onScroll = null
    }
  }, [stage, metre])

  /** 经过哪栋楼就拨响哪根弦。弹到的地方在画面正中；屏幕太宽，正中走不到画的两头时，就随画卷从最右匀速走到最左 */
  function strum(scroll: Handscroll) {
    const { current: m } = music
    const [min, max] = scroll.range
    const end = -HALF - scroll.extra
    const pace = max >= HALF && min <= end ? 1 : (HALF - end) / Math.max(1, max - min) // 弹奏走得比画卷快多少
    const head = pace === 1 ? scroll.at : HALF - (max - scroll.at) * pace
    const moved = m.head - head
    if (m.studio && moved && Math.abs(moved) < 400) {
      const now = m.studio.context.currentTime
      const [left, right] = [Math.min(head, m.head), Math.max(head, m.head)]
      for (const note of m.notes) {
        if (note.at < left || note.at >= right) continue
        // 自动展卷时按经过的先后补上时间差；用手拖就是划过琴弦，太密的略过
        const early = scroll.playing ? Math.abs(head - note.at) / Math.max(1, Math.abs(scroll.speed) * pace) : 0
        if (!scroll.playing && now - m.last < 0.05) continue
        m.last = now
        const when = now + Math.max(0, LATENCY - early)
        const strength = note.strength * (scroll.playing ? 1 : 0.75)
        play(m.studio, note, strength, when)
        m.ringing.push({ note, start: performance.now() })
      }
    }
    m.head = head
    if (m.studio) {
      const next = m.notes.find((note) => note.at < head)
      scroll.pace = !next || head - next.at > 200 ? HURRY : LISTEN
    }
    drawStrings()
  }

  /** 响着的弦：从天头垂到楼顶，颤几下淡去 */
  function drawStrings() {
    const { ringing } = music.current
    const canvas = strings.current
    if (!canvas || !ringing.length) return
    const ctx = canvas.getContext('2d')!
    const ratio = Math.min(devicePixelRatio, 2)
    const [w, h] = [desk.current!.clientWidth, height]
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) Object.assign(canvas, { width: Math.round(w * ratio), height: Math.round(h * ratio) })
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = ctx.fillStyle = getComputedStyle(canvas).color
    const now = performance.now()
    music.current.ringing = ringing.filter(({ note, start }) => {
      const age = (now - start) / 1000
      const { scroll } = note.home
      if (age > 2.2 || !scroll) return false
      const [u, v] = scroll.locate(note.top)
      const [x, y] = [u * w, v * h]
      const swing = Math.sin(age * 58) * Math.exp(-age * 2.6) * (note.grand ? 9 : 6)
      ctx.globalAlpha = Math.min(1, Math.exp(-age * 1.5) * 1.15)
      ctx.lineWidth = note.grand ? 2.4 : 1.5
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.quadraticCurveTo(x + swing * 2, y / 2, x, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, 2.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha *= 0.6
      ctx.beginPath()
      ctx.arc(x, y, 3 + age * (note.grand ? 26 : 15), 0, Math.PI * 2)
      ctx.stroke()
      return true
    })
    if (!music.current.ringing.length) ctx.clearRect(0, 0, w, h)
  }

  function start(scroll: Handscroll) {
    if (scroll.at <= scroll.range[0] + 1) scroll.moveTo(scroll.range[1]) // 已经到头，从卷首重来
    scroll.playing = true
    setPlaying(true)
  }
  /** 谱子；两座城接在一起时，曲子也接着弹 */
  function score() {
    const read = (home: Stage, shift: number) => (home.scroll ? compose(home.towers, home.scroll, home.tuning).map((note) => ({ ...note, at: note.at - shift, home })) : [])
    music.current.notes = [...read(stage, 0), ...(partner ? read(partner, SPAN) : [])]
    if (music.current.studio) prepare(music.current.studio, music.current.notes)
  }
  useEffect(() => {
    if (listening) score()
  }, [partner])
  function listen(on: boolean) {
    const { current: m } = music
    const { scroll } = stage
    if (!scroll) return
    m.studio = on ? openStudio() : null
    if (!on) scroll.pace = STROLL
    if (on) {
      score()
      start(scroll)
    }
    setListening(on)
    onListen(on)
  }
  useEffect(
    () => () => {
      music.current.studio = null
      onListen(false)
    },
    [],
  )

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
      const url = URL.createObjectURL(await makeHandscroll(stage, partner, data, stage.modest ? 900 : 1500))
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
          } else if (e.key === 'Escape' && !e.defaultPrevented) onClose()
        }}
      >
        <canvas ref={head} aria-hidden className="absolute top-0 left-0 h-full" style={{ width: HEAD * metre }} />
        <canvas ref={strings} aria-hidden className="absolute inset-0 size-full text-accent" />
        <canvas ref={tail} aria-hidden className="absolute top-0 left-0 h-full" style={{ width: TAIL * metre }} />
      </div>
      <div ref={roller} aria-hidden className="roller" />

      <div ref={tools}>
      <nav aria-label={t.handscroll} className="chrome absolute top-3 left-6 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-sm bg-surface/93 p-1 max-md:left-3 max-md:text-sm max-md:overflow-x-auto max-[430px]:*:px-1.5! max-[430px]:lang-en:*:text-[13px]! max-[389px]:lang-en:*:px-1! short:top-1">
        <button className="chip" onClick={onClose}>
          {t.rollUp}
        </button>
        <button
          className="chip"
          aria-pressed={playing}
          onClick={() => {
            const { scroll } = stage
            if (!scroll) return
            if (!scroll.playing) return start(scroll)
            scroll.playing = false
            setPlaying(false)
          }}
        >
          {t.unrollSlowly}
        </button>
        <button className="chip disabled:opacity-45" aria-pressed={listening} disabled={silent} title={silent ? t.listenSilent : `${t.listenHint}${t.tunings[stage.tuning]}`} onClick={() => listen(!listening)}>
          {t.listen}
        </button>
        {(listening || sounding) && <Volume className="mx-2 w-24 max-md:hidden" />}
        <button className="chip disabled:opacity-45" aria-pressed={pairing} disabled={saving === 'busy'} title={t.pairHint} onMouseDown={(e) => e.preventDefault()} onClick={onPair}>
          {t.pair}
        </button>
        <button className="chip" aria-expanded={sealing} title={t.signetLabel} onClick={() => setSealing((on) => !on)}>
          {t.signet}
        </button>
        <button className="chip disabled:opacity-45" disabled={saving === 'busy' || waiting} onClick={save}>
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
          className="mx-2 w-48 min-w-0 shrink accent-accent max-md:hidden"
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
      {sealing && (
        <div className="panel absolute top-16 left-6 z-30 w-64 p-3 max-md:left-3 short:top-12" onKeyDown={(e) => e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing && setSealing(false)}>
          <SignetInput signet={signet} onChange={onSignet} />
        </div>
      )}
      </div>
    </>
  )
}
