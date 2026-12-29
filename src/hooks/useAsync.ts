import { useEffect, useRef, useState } from 'react'

export interface AsyncState<T> {
  data?: T
  failed: boolean
  loading: boolean
}

/** key 变化时重新请求并丢弃旧结果；refreshMs 到期时静默刷新，失败则保留旧数据 */
export function useAsync<T>(key: string, load: (signal: AbortSignal) => Promise<T>, refreshMs?: number): AsyncState<T> {
  const [state, setState] = useState<{ key: string; data?: T; failed: boolean }>({ key: '', failed: false })
  const latest = useRef(load)
  latest.current = load

  useEffect(() => {
    const controller = new AbortController()
    const run = () =>
      latest.current(controller.signal).then(
        (data) => {
          if (!controller.signal.aborted) setState({ key, data, failed: false })
        },
        () => {
          if (!controller.signal.aborted) setState((s) => (s.key === key && s.data ? s : { key, failed: true }))
        },
      )
    run()
    const timer = refreshMs ? setInterval(run, refreshMs) : undefined
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [key, refreshMs])

  return state.key === key ? { ...state, loading: false } : { failed: false, loading: true }
}
