import { useEffect, useRef, useState } from 'react'
import type { PosterData } from '../poster/data'
import type { Signet } from '../poster/signet'
import { makePoster, TEMPLATES } from '../poster/templates'
import type { Stage } from '../scene/stage'
import { useText } from '../i18n'
import CloseIcon from './CloseIcon'
import SignetInput from './SignetInput'

interface Props {
  stage: Stage
  data: PosterData
  signet: Signet
  onSignet: (signet: Signet) => void
  housed: boolean // 画的是自己家，可以标出来
  onClose: () => void
}

export default function PosterDialog({ stage, data, signet, onSignet, housed, onClose }: Props) {
  const { t } = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot] = useState(data) // 打开期间时间和天气可能刷新，海报以打开那一刻为准
  const [template, setTemplate] = useState(TEMPLATES[0])
  const [images, setImages] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const urls = useRef<string[]>([])
  const [marked, setMarked] = useState(false)
  const [absent, setAbsent] = useState(false) // 要标自己家，但这个角度看不到
  // 名字停笔以后再重画
  const [stamped, setStamped] = useState(signet)
  useEffect(() => {
    const timer = setTimeout(() => setStamped(signet), 450)
    return () => clearTimeout(timer)
  }, [signet])
  const version = `${template.id} ${stamped.text.trim() && `${stamped.kind} ${stamped.text}`} ${marked}`
  const image = images[version]
  // 新的还没画好时先留着旧的，不闪
  const shown = useRef<{ id: string; url: string }>(null)
  if (image) shown.current = { id: template.id, url: image }
  const visible = image ?? (shown.current?.id === template.id && !error ? shown.current.url : undefined)

  useEffect(() => {
    dialog.current!.showModal()
    return () => urls.current.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  useEffect(() => {
    if (image) return
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    makePoster(stage, template, { ...snapshot, signet: stamped, home: marked ? t.homeTag : undefined }).then(
      ({ blob, found }) => {
        if (signal.aborted) return
        if (marked) setAbsent(!found)
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        setImages((all) => ({ ...all, [version]: url }))
      },
      (e) => {
        if (!signal.aborted) {
          console.error(e)
          setError(t.frameFailed)
        }
      },
    )
    return () => controller.abort()
  }, [version, attempt])

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={t.frameLabel}
      className="m-auto max-h-[96dvh] max-w-[94vw] overflow-y-auto panel text-text backdrop:bg-black/60 max-sm:w-[94vw]"
    >
      <div className="grid gap-6 p-6 sm:grid-cols-[auto_13rem] max-sm:p-4">
        <div
          className="relative grid h-[min(82dvh,46rem)] w-[min(60vw,94vw-19rem,46rem)] place-items-center overflow-hidden max-sm:h-[52dvh] max-sm:w-full"
        >
          {visible ? (
            <img src={visible} alt={t.posterAlt(snapshot.place, t.formats[template.id])} className="absolute inset-0 size-full object-contain" />
          ) : (
            <div role="status" className="px-6 text-center text-sub">
              {error || t.framing}
              {error && (
                <button className="mt-3 block w-full rounded-sm bg-fill py-2" onClick={() => setAttempt((n) => n + 1)}>
                  {t.retry}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="text-xl">{t.frame}</h2>
            <button
              aria-label={t.close}
              className="grid size-8 place-items-center rounded-sm hover:bg-fill"
              onClick={() => dialog.current!.close()}
            >
              <CloseIcon />
            </button>
          </div>
          <div role="group" aria-label={t.format} className="mt-4 grid gap-1 max-sm:grid-cols-3">
            {TEMPLATES.map((f) => (
              <button
                key={f.id}
                aria-pressed={f === template}
                onClick={() => setTemplate(f)}
                className="rounded-sm px-3 py-2 text-left hover:bg-fill aria-pressed:bg-accent aria-pressed:text-on-accent max-sm:text-center"
              >
                {t.formats[f.id]}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-2">
            <SignetInput signet={signet} onChange={onSignet} />
            {housed && (
              <button className="chip" aria-pressed={marked} title={t.markHomeHint} onClick={() => setMarked((on) => !on)}>
                {t.markHome}
              </button>
            )}
            {marked && absent && <p role="status" className="text-xs leading-relaxed text-sub">{t.homeAbsent}</p>}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-sub">
            {t.pixels(template.width, template.height)}
            {snapshot.japanese && <span className="mt-1 block">{t.japanNotice}</span>}
          </p>
          <a
            href={image}
            download={`${snapshot.place}-${t.formats[template.id]}.png`}
            aria-disabled={!image}
            className="mt-auto rounded-sm bg-accent py-2.5 text-center text-on-accent hover:opacity-90 aria-disabled:pointer-events-none aria-disabled:opacity-35 max-sm:mt-4"
          >
            {t.download}
          </a>
        </div>
      </div>
    </dialog>
  )
}
