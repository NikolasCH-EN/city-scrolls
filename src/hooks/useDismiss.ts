import { useEffect, useRef, type RefObject } from 'react'

/** 展开的面板：点外面、按 Esc、用 Tab 走出去都会收起。root 里要包含打开它的按钮 */
export function useDismiss(root: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const inside = (target: EventTarget | null) => target instanceof Node && root.current?.contains(target)
    const down = (e: PointerEvent) => !inside(e.target) && close.current()
    const press = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
      e.preventDefault() // 骑鹤、观星也听 Esc，这一下只关面板
      if (inside(document.activeElement)) root.current!.querySelector<HTMLElement>('[aria-expanded=true]')?.focus()
      close.current()
    }
    const tab = (e: KeyboardEvent) => e.key === 'Tab' && !inside(document.activeElement) && close.current()
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', press, true)
    document.addEventListener('keyup', tab)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', press, true)
      document.removeEventListener('keyup', tab)
    }
  }, [root, open])
}
