import type { ReactNode } from 'react'
import { THEMES, type ThemeId } from '../map/themes'

// 同一组楼画三种样子，缩略图就是切换后的效果
const TOWERS = [
  { x: 5, y: 20, w: 9 }, { x: 15, y: 11, w: 8 }, { x: 24, y: 16, w: 10 },
  { x: 35, y: 6, w: 8 }, { x: 44, y: 14, w: 9 }, { x: 54, y: 21, w: 8 },
]
const windows = TOWERS.flatMap(({ x, y, w }, t) =>
  Array.from({ length: Math.floor((38 - y) / 4) }, (_, i) => ({ x: x + 1.5, y: y + 2 + i * 4, w: w - 3, lit: (t * 5 + i * 3) % 4 })),
)

const LOOKS: Record<ThemeId, { sky: [string, string]; tower: (i: number) => string; window: (lit: number) => string }> = {
  real: { sky: ['#7db4e2', '#f3dcc0'], tower: (i) => ['#a9836f', '#dcd6cb', '#8fa6b2'][i % 3], window: () => '#5e7482' },
  clay: { sky: ['#dfe2e3', '#efede8'], tower: (i) => ['#ffffff', '#f3f1ec', '#faf9f6'][i % 3], window: () => '#dcd9d1' },
  neon: {
    sky: ['#0a0c1c', '#34204f'],
    tower: () => '#10142a',
    window: (lit) => ['#ff4f9a', '#3fe0ee', '#1c2140', '#ffb454'][lit],
  },
}

function Skyline({ id }: { id: ThemeId }): ReactNode {
  const { sky, tower, window } = LOOKS[id]
  return (
    <svg aria-hidden viewBox="0 0 68 40" className="block h-10 w-17 rounded-[7px] short:h-7 short:w-12">
      <linearGradient id={`sky-${id}`} x2="0" y2="1">
        <stop stopColor={sky[0]} />
        <stop offset="1" stopColor={sky[1]} />
      </linearGradient>
      <rect width="68" height="40" fill={`url(#sky-${id})`} />
      {TOWERS.map((t, i) => (
        <rect key={t.x} x={t.x} y={t.y} width={t.w} height={40 - t.y} fill={tower(i)} />
      ))}
      {windows.map((w) => (
        <rect key={`${w.x}-${w.y}`} x={w.x} y={w.y} width={w.w} height="1.6" fill={window(w.lit)} />
      ))}
    </svg>
  )
}

export default function ThemePicker({ value, onChange }: { value: ThemeId; onChange: (id: ThemeId) => void }) {
  return (
    <div role="group" aria-label="风格" className="flex shrink-0 gap-2">
      {THEMES.map(({ id, name }) => (
        <button key={id} aria-pressed={id === value} onClick={() => onChange(id)} className="group grid justify-items-center gap-1">
          <span className="rounded-[10px] p-[3px] ring-2 ring-transparent group-hover:ring-line group-aria-pressed:ring-text">
            <Skyline id={id} />
          </span>
          <span className="text-xs text-sub group-aria-pressed:font-medium group-aria-pressed:text-text short:sr-only">{name}</span>
        </button>
      ))}
    </div>
  )
}
