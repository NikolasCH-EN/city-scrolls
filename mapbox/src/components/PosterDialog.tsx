import { useEffect, useRef, useState } from 'react'
import { makePoster } from '../poster/make'
import { HEIGHT, TEMPLATES, WIDTH, type PosterData } from '../poster/templates'
import CloseIcon from './CloseIcon'

export default function PosterDialog({ data, onClose }: { data: PosterData; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot] = useState(data) // 打开期间时间和天气可能刷新，海报以打开那一刻为准
  const [template, setTemplate] = useState(TEMPLATES[0])
  const [images, setImages] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const urls = useRef<string[]>([])
  const image = images[template.id]

  useEffect(() => {
    dialog.current!.showModal()
    return () => urls.current.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  useEffect(() => {
    if (image) return
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    makePoster(template, snapshot, signal).then(
      (blob) => {
        if (signal.aborted) return
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        setImages((all) => ({ ...all, [template.id]: url }))
      },
      (e) => {
        if (!signal.aborted) setError(e instanceof Error ? e.message : '生成失败')
      },
    )
    return () => controller.abort()
  }, [template, attempt])

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label="生成海报"
      className="m-auto max-h-[96dvh] max-w-[94vw] overflow-y-auto rounded-2xl bg-surface text-text shadow-lift backdrop:bg-black/55"
    >
      <div className="grid gap-6 p-6 sm:grid-cols-[auto_14rem] max-sm:p-4">
        <div
          className="grid h-[min(82dvh,46rem)] max-w-full place-items-center overflow-hidden rounded-md bg-fill max-sm:h-[52dvh]"
          style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
        >
          {image ? (
            <img src={image} alt={`${snapshot.title}海报预览，${template.name}版式`} className="h-full w-full object-contain" />
          ) : (
            <div role="status" className="px-6 text-center text-sub">
              {error || '正在绘制海报'}
              {error && (
                <button className="mt-3 block w-full rounded-lg bg-surface py-2 text-text" onClick={() => setAttempt((n) => n + 1)}>
                  重试
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl">海报</h2>
            <button
              aria-label="关闭"
              className="grid size-8 place-items-center rounded-full hover:bg-fill"
              onClick={() => dialog.current!.close()}
            >
              <CloseIcon />
            </button>
          </div>
          <div role="group" aria-label="版式" className="mt-4 grid gap-1 max-sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                aria-pressed={t === template}
                onClick={() => setTemplate(t)}
                className="rounded-lg px-3 py-2 text-left hover:bg-fill aria-pressed:bg-fill aria-pressed:font-medium max-sm:text-center"
              >
                {t.name}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-sub">
            PNG，{WIDTH} × {HEIGHT} 像素
            {snapshot.country === '日本' && '。日本地图数据的印刷品仅限教育或私人用途'}
          </p>
          <a
            href={image}
            download={`${snapshot.title}-${template.name}.png`}
            aria-disabled={!image}
            className="mt-auto rounded-lg bg-text py-2.5 text-center font-medium text-surface hover:opacity-85 aria-disabled:pointer-events-none aria-disabled:opacity-35 max-sm:mt-4"
          >
            下载
          </a>
        </div>
      </div>
    </dialog>
  )
}
