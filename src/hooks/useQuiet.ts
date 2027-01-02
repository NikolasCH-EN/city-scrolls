import { useEffect, useRef, useState } from 'react'

const REST = 5000 // 多久没动静就把按钮藏起来（毫秒）
// 面板开着、键盘或鼠标停在按钮上时不藏
const HELD = '.chrome [aria-expanded=true], .chrome :focus-visible, dialog[open]'
const HOVERED = '.chrome:hover'
const FLYING = /^(Arrow|Key[WASD]$|Space$)/

/** 一会儿没动静，就只留画面。busy 表示现在不能藏；已经藏起来的不惊动，巡游换城时不会一亮一亮的 */
export function useQuiet(busy: boolean) {
  const [quiet, setQuiet] = useState(false)
  const state = useRef({ quiet, busy })
  state.current = { quiet, busy }
  const wait = useRef(() => {})
  useEffect(() => {
    let timer = 0
    let last = ''
    let woken = false // 这一下是用来唤出按钮的，不能顺带按中按钮
    const rest = () => {
      if (!document.querySelector(HELD) && !(matchMedia('(hover: hover)').matches && document.querySelector(HOVERED))) setQuiet(true)
    }
    wait.current = () => {
      clearTimeout(timer)
      if (!state.current.busy) timer = window.setTimeout(rest, REST)
    }
    const stir = () => {
      setQuiet(false)
      wait.current()
    }
    // 骑鹤、观星时按着拖和按方向键是在看画，不算动静
    const viewing = (e: Event) => e.target instanceof Element && e.target.closest('[role=application]') !== null
    const move = (e: PointerEvent) => {
      const at = `${e.clientX} ${e.clientY}`
      if (at === last || (e.buttons && viewing(e))) return // 按钮消失时浏览器会补发一次没有位移的移动
      last = at
      stir()
    }
    const down = () => {
      woken = state.current.quiet
      stir()
    }
    const click = (e: MouseEvent) => {
      if (woken && e.detail && e.target instanceof Element && e.target.closest('.chrome')) {
        e.stopPropagation()
        e.preventDefault()
      }
      woken = false
    }
    const press = (e: KeyboardEvent) => !(FLYING.test(e.code) && viewing(e)) && stir()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('click', click, true)
    window.addEventListener('keydown', press, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('keydown', press, true)
    }
  }, [])
  useEffect(() => wait.current(), [busy]) // 忙起来就停表，忙完重新数
  return quiet
}
