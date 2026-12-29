import { useEffect, useState } from 'react'
import { useText } from '../i18n'
import type { Stage } from '../scene/stage'
import CloseIcon from './CloseIcon'

const LENGTH = 15_000 // 测多久
const WARM_UP = 1500 // 刚开始转动的头一会儿不算

interface Result {
  average: number
  slow: number // 最慢的 5% 折算成的帧数
}

/** 帧间隔（毫秒）换算成每秒多少帧 */
function summarize(intervals: number[]): Result | null {
  if (intervals.length < 5) return null
  const sorted = [...intervals].sort((a, b) => a - b)
  const total = intervals.reduce((s, v) => s + v, 0)
  return { average: (1000 * intervals.length) / total, slow: 1000 / sorted[Math.floor(sorted.length * 0.95)] }
}

/** 检测页：让画面转起来，量一量这台设备画得动不动 */
export default function CheckPanel({ stage, onClose }: { stage: Stage; onClose: () => void }) {
  const { t } = useText()
  const [round, setRound] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [copied, setCopied] = useState<boolean | null>(null) // 还没点过是 null

  useEffect(() => {
    const intervals: number[] = []
    let time = 0
    let shown = 0
    setElapsed(0)
    setResult(null)
    setCopied(null)
    stage.turning = true
    stage.onFrame = (delta) => {
      if (delta > 1000) return // 切到了后台
      time += delta
      if (time > WARM_UP) intervals.push(delta)
      if (time - shown < 500 && time < LENGTH) return
      shown = time
      setElapsed(Math.min(time, LENGTH))
      setResult(summarize(intervals))
      if (time >= LENGTH) stop()
    }
    const stop = () => {
      stage.onFrame = null
      stage.turning = false
    }
    return stop
  }, [stage, round])

  const done = elapsed >= LENGTH
  const device = stage.describe()
  const verdict = result && t.verdicts[result.average >= 50 && result.slow >= 30 ? 'smooth' : result.average >= 30 ? 'fine' : 'slow']
  const rows: [string, string][] = [
    [t.frameRate, result ? t.perSecond(Math.round(result.average)) : '…'],
    [t.slowest, result ? t.perSecond(Math.round(result.slow)) : '…'],
    [t.loadTime, t.seconds(device.loadTime / 1000)],
    [t.clarity, `${Math.round(device.clarity * 100)}%`],
    [t.canvas, `${device.width} × ${device.height}`],
    [t.graphics, device.graphics],
  ]

  return (
    <aside aria-label={t.check} className="panel relative max-h-full overflow-y-auto p-5">
      <button aria-label={t.close} onClick={onClose} className="absolute top-3 right-3 grid size-8 place-items-center rounded-sm hover:bg-fill">
        <CloseIcon />
      </button>
      <h2 className="pr-10 text-lg">{t.check}</h2>
      <p role="status" className="mt-1 min-h-[3em] leading-normal">{done ? verdict : t.checking(Math.ceil((LENGTH - elapsed) / 1000))}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-[15px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-sub">{label}</dt>
            <dd className="tabular-nums [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex gap-1">
        <button className="chip bg-accent text-on-accent hover:bg-accent disabled:opacity-45" disabled={!done} onClick={() => setRound((n) => n + 1)}>
          {t.checkAgain}
        </button>
        <button
          className="chip disabled:opacity-45"
          disabled={!done}
          onClick={() => navigator.clipboard.writeText([...rows.map((r) => r.join(': ')), navigator.userAgent].join('\n')).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied === null ? t.copyResult : copied ? t.copied : t.copyFailed}
        </button>
      </div>
    </aside>
  )
}
