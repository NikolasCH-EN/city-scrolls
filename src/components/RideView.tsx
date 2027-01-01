import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useText } from '../i18n'
import type { Stage } from '../scene/stage'

const REIN = 95 // 拖多远算拉到底（像素）
const KEYS: Record<string, [turn: number, rise: number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1],
}

interface Props {
  stage: Stage
  slot: HTMLElement | null // 说明放在画面底部
  clear: boolean // 没有别的面板开着
  drawable: boolean // 画面备好了，可以装裱
  painting: boolean // 画法与天时的面板开着没有
  onPaint: () => void
  onFrame: () => void
  onClose: () => void
}

/** 骑鹤：按住往哪边拖就往哪边飞，松手平飞。怎么飞由 stage 管，这里只管操作 */
export default function RideView({ stage, slot, clear, drawable, painting, onPaint, onFrame, onClose }: Props) {
  const { t } = useText()
  const pad = useRef<HTMLDivElement>(null)
  const rein = useRef<HTMLDivElement>(null)
  const pull = useRef<{ id: number; x: number; y: number; turn: number; rise: number } | null>(null)
  const pressed = useRef(new Set<string>())
  const [rush, setRush] = useState(false)
  const [hint, setHint] = useState(true)
  const hurried = useRef(rush)
  hurried.current = rush
  const leave = useRef(onClose)
  leave.current = onClose

  function steer() {
    let { turn, rise } = pull.current ?? { turn: 0, rise: 0 }
    for (const key of pressed.current) {
      turn += KEYS[key]?.[0] ?? 0
      rise += KEYS[key]?.[1] ?? 0
    }
    const limit = (v: number) => Math.min(1, Math.max(-1, v))
    stage.steer(limit(turn), limit(rise), hurried.current || pressed.current.has('Space'))
  }
  useEffect(steer, [stage, rush])

  // 面板关掉、用鼠标点过按钮或拖过滑杆以后，按键仍然管飞行
  const free = useRef(clear)
  free.current = clear
  useEffect(() => {
    const back = () => free.current && pad.current?.focus({ preventScroll: true })
    back()
    const clicked = (e: MouseEvent) => e.detail && setTimeout(back)
    const slid = () => document.activeElement?.matches('input[type=range]') && setTimeout(back)
    window.addEventListener('click', clicked)
    window.addEventListener('pointerup', slid)
    return () => {
      window.removeEventListener('click', clicked)
      window.removeEventListener('pointerup', slid)
    }
  }, [clear])

  useEffect(() => {
    const timer = setTimeout(() => setHint(false), 14_000)
    const busy = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') !== null || e.defaultPrevented || (e.target as HTMLElement).matches?.('input:not([type=range]), [role=option], [role=listbox]')
    const down = (e: KeyboardEvent) => {
      if (busy(e)) return
      if (e.key === 'Escape') return leave.current()
      if ((e.target as HTMLElement).matches?.('input')) return // 滑杆自己要用方向键
      // 焦点在按钮上时，空格是按那个按钮
      if (!KEYS[e.code] && (e.code !== 'Space' || (e.target as HTMLElement).matches?.('button, a'))) return
      e.preventDefault()
      pressed.current.add(e.code)
      steer()
    }
    const up = (e: KeyboardEvent) => pressed.current.delete(e.code) && steer()
    const release = () => {
      pressed.current.clear()
      steer()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [stage])

  function drag(e: PointerEvent) {
    const from = pull.current
    if (!from || from.id !== e.pointerId) return
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y]
    const far = Math.hypot(dx, dy)
    const firm = Math.min(1, Math.max(0, far - 6) / REIN)
    from.turn = far ? (dx / far) * firm : 0
    from.rise = far ? (-dy / far) * firm : 0
    const knob = rein.current!.firstElementChild as HTMLElement
    knob.style.transform = `translate(${from.turn * 34}px, ${-from.rise * 34}px)`
    steer()
  }
  function release(e: PointerEvent) {
    if (pull.current?.id !== e.pointerId) return
    pull.current = null
    rein.current!.style.opacity = '0'
    steer()
  }

  return (
    <>
      <div
        ref={pad}
        tabIndex={0}
        role="application"
        aria-label={t.rideLabel}
        className="absolute inset-0 cursor-grab touch-none outline-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (pull.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: 0, rise: 0 }
          const box = e.currentTarget.getBoundingClientRect()
          rein.current!.style.translate = `${e.clientX - box.left}px ${e.clientY - box.top}px`
          rein.current!.style.opacity = '1'
          drag(e)
        }}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div ref={rein} aria-hidden className="pointer-events-none absolute -top-12 -left-12 grid size-24 place-items-center rounded-full border border-text/35 opacity-0 transition-opacity">
          <span className="size-8 rounded-full bg-accent/80" />
        </div>
      </div>
      <nav aria-label={t.ride} className="absolute top-6 left-6 flex gap-1 rounded-sm bg-surface/88 p-1.5 max-md:top-3 max-md:left-3 max-md:gap-0 max-md:p-1 max-md:text-sm short:top-2">
        <button className="chip" onClick={onClose}>
          {t.dismount}
        </button>
        <button
          className="chip"
          aria-pressed={rush}
          title={t.rushHint}
          onClick={() => setRush((on) => !on)}
        >
          {t.rush}
        </button>
        <button
          className="chip"
          aria-pressed={painting}
          title={t.controls}
          onClick={onPaint}
        >
          {t.palette}
        </button>
        <button className="chip disabled:opacity-45" disabled={!drawable} onClick={onFrame}>
          {t.frame}
        </button>
      </nav>
      {hint && !painting && slot && createPortal(
        <p role="status" className="panel max-w-2xl px-4 py-2 text-center text-sm leading-relaxed">
          {stage.modest ? t.rideTouch : t.rideHelp}
        </p>,
        slot,
      )}
    </>
  )
}
