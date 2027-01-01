import { useEffect, useRef, useState } from 'react'
import { useText } from '../i18n'

const QUIET = 3500 // 多久没动静就把按钮和鼠标藏起来（毫秒）

interface Props {
  framed: boolean
  onFramed: () => void
  roaming: boolean // 隔一阵换一座城
  onRoaming: () => void
  onClose: () => void
}

/** 挂画：全屏、常亮，平时什么按钮都没有，动一下鼠标才出来 */
export default function HangView({ framed, onFramed, roaming, onRoaming, onClose }: Props) {
  const { t } = useText()
  const [shown, setShown] = useState(true)
  const bar = useRef<HTMLElement>(null)
  const leave = useRef(onClose)
  leave.current = onClose

  useEffect(() => {
    let timer = 0
    const stir = () => {
      setShown(true)
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        // 藏起来的按钮不留焦点；再按 Tab 会从这里接着走
        if (bar.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        setShown(false)
      }, QUIET)
    }
    const press = (e: KeyboardEvent) => (e.key === 'Escape' && !e.defaultPrevented ? leave.current() : stir())
    // 按 Esc 退出全屏时，浏览器不一定把按键告诉网页
    const full = () => !document.fullscreenElement && leave.current()
    stir()
    window.addEventListener('pointermove', stir)
    window.addEventListener('pointerdown', stir)
    window.addEventListener('keydown', press)
    document.addEventListener('fullscreenchange', full)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', stir)
      window.removeEventListener('pointerdown', stir)
      window.removeEventListener('keydown', press)
      document.removeEventListener('fullscreenchange', full)
    }
  }, [])

  // 挂着的时候不让屏幕自己关掉；切走再回来要重新申请
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let current = true
    const hold = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const got = await navigator.wakeLock?.request('screen')
        if (current) lock = got ?? null
        else got?.release()
      } catch {
        // 省电模式下会被拒绝，照常显示
      }
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', hold)
      lock?.release()
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.cursor = shown ? '' : 'none'
    return () => {
      document.documentElement.style.cursor = ''
    }
  }, [shown])

  return (
    <nav
      ref={bar}
      data-hang
      aria-label={t.hang}
      onFocus={() => setShown(true)}
      className={`panel absolute bottom-10 left-1/2 z-20 flex -translate-x-1/2 gap-1 p-1.5 transition-opacity duration-500 max-md:bottom-28 max-md:text-sm ${shown ? '' : 'pointer-events-none opacity-0'}`}
    >
      <button className="chip" onClick={onClose}>
        {t.unhang}
      </button>
      <button className="chip" aria-pressed={framed} onClick={onFramed}>
        {t.framed}
      </button>
      <button className="chip" aria-pressed={roaming} title={t.roamHint} onClick={onRoaming}>
        {t.roam}
      </button>
    </nav>
  )
}
