import { goToView, VIEWS } from '../map/camera'

export type Motion = 'none' | 'orbit' | 'tour'
const MOTIONS = [
  { id: 'orbit', name: '环绕', hint: '绕当前位置缓慢旋转' },
  { id: 'tour', name: '巡游', hint: '每 30 秒换一座城市' },
] as const

const button =
  'shrink-0 rounded-lg px-3 py-1.5 hover:bg-fill aria-pressed:bg-text aria-pressed:text-surface'

export default function CameraControls({ motion, onMotion }: { motion: Motion; onMotion: (motion: Motion) => void }) {
  return (
    <div role="group" aria-label="视角" className="flex shrink-0 gap-1 md:flex-col short:flex-row">
      <div className="flex gap-1">
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((id) => (
          <button key={id} className={button} onClick={() => goToView(id)}>
            {VIEWS[id].name}
          </button>
        ))}
      </div>
      <div className="flex gap-1">
        {MOTIONS.map(({ id, name, hint }) => (
          <button
            key={id}
            title={hint}
            aria-pressed={motion === id}
            className={`${button} bg-fill md:flex-1`}
            onClick={() => onMotion(motion === id ? 'none' : id)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
