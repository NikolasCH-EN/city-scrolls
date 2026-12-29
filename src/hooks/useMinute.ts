import { useEffect, useState } from 'react'

/** 每分钟触发一次重渲染 */
export function useMinute() {
  const [, setMinute] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setMinute((m) => m + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
}
