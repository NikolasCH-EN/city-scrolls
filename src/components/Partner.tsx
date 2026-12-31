import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Stats } from '../scene/buildings'
import { Stage, type Scene } from '../scene/stage'
import { viewAt } from '../scene/views'

interface Props {
  lead: Stage
  scene: Scene
  bare: number // 楼群隐去多少，与主卷一致
  onReady: (stage: Stage, stats: Stats) => void
  onFailed: () => void
}

/** 双城合璧的第二座城：自己有一张画布，叠在主卷上面，跟着主卷走 */
export default function Partner({ lead, scene, bare, onReady, onFailed }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const own = useRef<Stage>(null)
  const latest = useRef(scene)
  const painted = useRef(`${scene.style.id} ${scene.season}`)
  latest.current = scene

  useEffect(() => {
    let stage: Stage
    let current = true
    try {
      stage = new Stage(box.current!, true)
    } catch {
      onFailed()
      return
    }
    stage.onLost = onFailed
    stage
      .load(latest.current.city, false, () => {
        stage.setScene(latest.current)
        return viewAt(latest.current.city, latest.current.hour)
      })
      .then(
        (stats) => {
          if (!current || !stats) return
          own.current = stage
          stage.reveal(bare, 1)
          stage.unroll(true)
          lead.join(stage)
          onReady(stage, stats)
        },
        (e) => {
          if (!current) return
          console.error(e)
          onFailed()
        },
      )
    return () => {
      current = false
      own.current = null
      lead.join(null)
      stage.onLost = () => {}
      stage.dispose()
    }
  }, [lead])

  const { city, style, hour, atmosphere, season, show } = scene
  useLayoutEffect(() => {
    const { current: stage } = own
    if (!stage) return
    // 换画法或季节时和主卷一样溶解过渡，只是时间变了就直接换
    const next = `${style.id} ${season}`
    if (painted.current === next) stage.setScene(scene)
    else stage.transition(() => stage.setScene(scene))
    painted.current = next
  }, [city, style, hour, atmosphere, season, show])

  return <div ref={box} aria-hidden className="picture pointer-events-none invisible" />
}
