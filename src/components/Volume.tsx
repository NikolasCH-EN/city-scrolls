import { useState } from 'react'
import { useText } from '../i18n'
import { getVolume, setVolume } from '../sound/studio'

/** 音量滑杆，琴声和环境声一起管 */
export default function Volume({ className = '' }: { className?: string }) {
  const { t } = useText()
  const [value, setValue] = useState(getVolume)
  return (
    <input
      type="range"
      min={0}
      max={1}
      step={0.01}
      value={value}
      aria-label={t.volume}
      title={t.volume}
      className={`min-w-0 accent-accent ${className}`}
      onChange={(e) => {
        const next = Number(e.target.value)
        setValue(next)
        setVolume(next)
      }}
    />
  )
}
