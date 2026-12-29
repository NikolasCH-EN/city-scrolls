import type { ReactNode } from 'react'
import type { Weather } from '../api/weather'
import type { Article } from '../api/wikipedia'
import type { City } from '../data/cities'
import type { AsyncState } from '../hooks/useAsync'
import { cityName, formatCoords, useText, weatherName } from '../i18n'
import type { Stats } from '../scene/buildings'
import CloseIcon from './CloseIcon'

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-xs text-sub">{label}</dt>
      <dd className="mt-0.5 text-[15px]">{children}</dd>
    </div>
  )
}

interface Props {
  city: City
  weather: AsyncState<Weather>
  article: AsyncState<Article | null>
  stats: Stats | null
  drawing: boolean
  onClose: () => void
  onCheck: () => void
}

export default function InfoPanel({ city, weather, article, stats, drawing, onClose, onCheck }: Props) {
  const { lang, t } = useText()
  const w = weather.data
  const pending = weather.failed ? t.failed : t.loading
  const image = article.data?.image
  return (
    <aside aria-label={t.cityInfo} className="relative flex max-h-full flex-col panel overflow-hidden">
      <button
        aria-label={t.closeInfo}
        onClick={onClose}
        className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-sm bg-surface hover:opacity-80"
      >
        <CloseIcon />
      </button>
      <div className="min-h-0 overflow-y-auto">
        {image && (
          <figure>
            <img src={image.source} alt={t.imageAlt(cityName(city, lang))} className="h-44 w-full object-cover" />
            <figcaption className="px-5 pt-2 text-xs text-sub">
              {t.photo}{' '}
              <a className="underline" href={image.page} target="_blank" rel="noreferrer">
                {image.author}
              </a>
              {lang === 'zh' ? '，' : ', '}
              {image.licenseUrl ? (
                <a className="underline" href={image.licenseUrl} target="_blank" rel="noreferrer">
                  {image.license}
                </a>
              ) : (
                image.license
              )}
            </figcaption>
          </figure>
        )}
        <div className="p-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 pr-8">
            <Fact label={t.weather}>{w ? `${weatherName(w.code, lang)} ${w.temperature.toFixed(0)}°C` : pending}</Fact>
            <Fact label={t.wind}>{w ? `${w.wind.toFixed(0)} km/h` : pending}</Fact>
            <Fact label={t.elevation}>{w ? `${Math.round(w.elevation)} m` : pending}</Fact>
            <Fact label={t.buildings}>{stats ? t.buildingCount(stats.drawn, stats.count) : drawing ? t.loading : t.noData}</Fact>
            {stats && stats.count > 0 && (
              <>
                <Fact label={t.tallest}>{Math.round(stats.tallest)} m</Fact>
                <Fact label={t.estimated}>{(stats.estimated * 100).toFixed(0)}%</Fact>
              </>
            )}
            <Fact label={t.coordinates} wide>
              {formatCoords(city.center, lang)}
            </Fact>
          </dl>
          <div className="mt-5 leading-relaxed">
            {article.loading && <p className="text-sub">{t.articleLoading}</p>}
            {article.failed && <p className="text-sub">{t.articleFailed}</p>}
            {article.data === null && <p className="text-sub">{t.articleMissing}</p>}
            {article.data && <p>{article.data.extract}</p>}
          </div>
          <p className="mt-5 text-xs leading-relaxed text-sub">
            {t.weather}{' '}
            <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>{' '}
            (CC BY 4.0)
            {article.data && (
              <>
                {lang === 'zh' ? '，' : ', '}
                {t.article}{' '}
                <a className="underline" href={article.data.url} target="_blank" rel="noreferrer">
                  {t.wikipedia}
                </a>{' '}
                (CC BY-SA 4.0)
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-sub">
            <a className="underline" href="./licenses.md" target="_blank" rel="noreferrer">
              {t.licenses}
            </a>
            {' · '}
            <button className="underline" title={t.checkHint} onClick={onCheck}>
              {t.check}
            </button>
          </p>
          {city.experimental && <p className="mt-1 text-xs leading-relaxed text-sub">{t.unverified}</p>}
        </div>
      </div>
    </aside>
  )
}
