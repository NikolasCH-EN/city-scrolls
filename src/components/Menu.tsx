import { useRef } from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { useText, type Lang } from '../i18n'
import Card from './Card'
import Volume from './Volume'

const LANGS: [Lang, string][] = [['zh', '中文'], ['en', 'EN']]

export type Play = 'crane' | 'handscroll' | 'stars' | 'land' | 'hang'

interface Props {
  open: 'plays' | 'more' | null
  onOpen: (name: 'plays' | 'more' | null) => void
  choosing: boolean // 城市列表开着
  onCities: () => void
  onFrame: () => void
  gazing: boolean // 正在观星，“玩法”换成出来的按钮
  onLeave: () => void
  ready: boolean // 画面备好了，能开始玩
  onPlay: (play: Play) => void
  turning: boolean
  onTurning: () => void
  touring: boolean
  tourHint: string
  onTouring: () => void
  sounding: boolean
  onSound: () => void
  onInfo: () => void
  onCheck: () => void
  onLang: (lang: Lang) => void
}

/** 左上角的菜单：常用的直接放着，其余收进“玩法”和“更多” */
export default function Menu({ open, onOpen, choosing, onCities, onFrame, gazing, onLeave, ready, onPlay, turning, onTurning, touring, tourHint, onTouring, sounding, onSound, onInfo, onCheck, onLang }: Props) {
  const { lang, t } = useText()
  const root = useRef<HTMLElement>(null)
  useDismiss(root, open !== null, () => onOpen(null))
  const flip = (name: 'plays' | 'more') => onOpen(open === name ? null : name)
  const plays: [Play, string, string][] = [
    ['crane', t.ride, t.rideHint],
    ['handscroll', t.handscroll, t.handscrollHint],
    ['stars', t.stars, t.starsHint],
    ['land', t.land, t.landHint],
    ['hang', t.hang, t.hangHint],
  ]
  return (
    <nav ref={root} aria-label={t.tools} className="chrome">
      {/* 手机上语言开关放在菜单下面，横屏又排回一行 */}
      <div className="absolute top-6 left-6 flex items-start gap-2 max-md:top-3 max-md:left-3 max-md:flex-col short:top-2 short:flex-row">
        <div className="flex gap-0.5 rounded-sm bg-surface/93 p-1.5 max-md:p-1">
          {/* 按下时不抢焦点，否则城市列表先失焦关掉，松手又打开 */}
          <button className="chip" aria-pressed={choosing} onMouseDown={(e) => e.preventDefault()} onClick={onCities}>
            {t.cities}
          </button>
          {gazing ? (
            <button className="chip bg-accent text-on-accent" onClick={onLeave}>
              {t.leaveSky}
            </button>
          ) : (
            <button className="chip" aria-expanded={open === 'plays'} onClick={() => flip('plays')}>
              {t.plays}
            </button>
          )}
          <button className="chip disabled:opacity-45" disabled={!ready} onClick={onFrame}>
            {t.frame}
          </button>
          <button data-more className="chip" aria-expanded={open === 'more'} onClick={() => flip('more')}>
            {t.more}
          </button>
        </div>
        <div role="group" aria-label={t.language} className="flex gap-0.5 rounded-sm bg-surface/93 p-1.5 max-md:p-1">
          {LANGS.map(([id, name]) => (
            <button key={id} className="chip" lang={id === 'zh' ? 'zh-CN' : 'en'} aria-pressed={id === lang} onClick={() => onLang(id)}>
              {name}
            </button>
          ))}
        </div>
      </div>

      {open === 'plays' && (
        <div className="drop w-130 p-3.5 max-md:right-3 max-md:w-auto short:right-auto short:w-130">
          <div className="grid grid-cols-3 gap-x-3 gap-y-3.5 max-md:grid-cols-2 short:grid-cols-3">
            {plays.map(([id, name, note]) => (
              <Card key={id} picture={id} name={name} note={note} disabled={!ready} onClick={() => onPlay(id)} />
            ))}
          </div>
          <div className="mt-3.5 flex gap-1 border-t border-text/20 pt-3">
            <button className="chip" aria-pressed={turning} onClick={onTurning}>
              {t.orbit}
            </button>
            <button className="chip" aria-pressed={touring} title={tourHint} onClick={onTouring}>
              {t.tour}
            </button>
          </div>
        </div>
      )}
      {open === 'more' && (
        <div className="drop w-62 p-2">
          <button className="row" onClick={onInfo}>
            {t.cityInfo}
          </button>
          <button className="row" aria-pressed={sounding} title={t.soundHint} onClick={onSound}>
            {t.sound}
            <span aria-hidden>{sounding ? t.on : t.off}</span>
          </button>
          <label className="flex items-center gap-3 px-3 py-1.5 text-[13px] text-sub">
            {t.volume}
            <Volume className="h-7 flex-1" />
          </label>
          <button className="row" title={t.checkHint} onClick={onCheck}>
            {t.check}
          </button>
        </div>
      )}
    </nav>
  )
}
