import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useText } from '../i18n'
import type { Stage } from '../scene/stage'

interface Props {
  stage: Stage
  slot: HTMLElement | null
  choosing: boolean // 现在能不能点选别的楼
}

/** 自己家楼顶上的小签；点别的楼可以改认 */
export default function HomeTag({ stage, slot, choosing }: Props) {
  const { t } = useText()
  const tag = useRef<HTMLDivElement>(null)
  const [housed, setHoused] = useState(stage.housed)
  const [settled, setSettled] = useState(stage.settled) // 点过“就是它”，提示收起来

  useEffect(() => {
    stage.onView = () => {
      const { current: element } = tag
      if (!element) return
      const spot = stage.homeSpot
      element.style.opacity = spot ? '1' : '0'
      if (spot) element.style.translate = `calc(${spot.x * 100}vw - 50%) calc(${spot.y * 100}dvh - 100%)`
    }
    stage.wake()
    return () => {
      stage.onView = null
    }
  }, [stage])

  useEffect(() => {
    if (!choosing || settled) return
    const { canvas } = stage
    let from: { x: number; y: number; time: number } | null = null
    const down = (e: PointerEvent) => (from = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY, time: e.timeStamp } : null)
    const up = (e: PointerEvent) => {
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 7 || e.timeStamp - from.time > 600) return
      const box = canvas.getBoundingClientRect()
      if (stage.pickHome(e.clientX - box.left, e.clientY - box.top)) setHoused(true)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointerup', up)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
    }
  }, [stage, choosing, settled])

  return (
    <>
      <div ref={tag} aria-hidden className="pointer-events-none absolute top-0 left-0 grid justify-items-center opacity-0 transition-opacity">
        <span className="rounded-[2px] bg-accent px-1 py-1.5 text-sm leading-none tracking-[0.1em] text-on-accent [writing-mode:vertical-rl] lang-en:px-1.5 lang-en:[writing-mode:horizontal-tb]">{t.homeTag}</span>
        <span className="h-5 w-px bg-accent" />
      </div>
      {choosing && !settled && slot && createPortal(
        <p role="status" className="chrome panel flex max-w-xl items-center gap-3 py-1.5 pr-1.5 pl-4 text-sm leading-relaxed">
          {housed ? t.homePick : t.homeMissing}
          {housed && (
            <button className="chip bg-accent text-on-accent" onClick={() => setSettled((stage.settled = true))}>
              {t.homeSettled}
            </button>
          )}
        </p>,
        slot,
      )}
    </>
  )
}
