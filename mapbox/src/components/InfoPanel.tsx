import type { ReactNode } from 'react'
import { weatherName, type Weather } from '../api/weather'
import type { Article } from '../api/wikipedia'
import { formatCoords, type City } from '../data/cities'
import type { AsyncState } from '../hooks/useAsync'
import type { BuildingStats } from '../map/scene'
import CloseIcon from './CloseIcon'

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-xs text-sub">{label}</dt>
      <dd className="mt-0.5 text-[15px] font-medium tabular-nums">{children}</dd>
    </div>
  )
}

interface Props {
  city: City
  weather: AsyncState<Weather>
  article: AsyncState<Article | null>
  stats: BuildingStats | null
  onClose: () => void
}

export default function InfoPanel({ city, weather, article, stats, onClose }: Props) {
  const w = weather.data
  const pending = weather.failed ? '获取失败' : '读取中'
  const image = article.data?.image
  return (
    <aside aria-label="城市资料" className="relative flex max-h-full flex-col overflow-hidden rounded-2xl bg-surface shadow-lift">
      <button
        aria-label="收起资料"
        onClick={onClose}
        className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-full bg-surface shadow-lift hover:bg-fill"
      >
        <CloseIcon />
      </button>
      <div className="min-h-0 overflow-y-auto">
        {image && (
          <img src={image.source} alt={`${city.name}的维基百科配图`} className="h-44 w-full object-cover" />
        )}
        <div className="p-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 pr-8">
            <Fact label="天气">{w ? `${weatherName(w.code)} ${w.temperature.toFixed(0)}°C` : pending}</Fact>
            <Fact label="风速">{w ? `${w.wind.toFixed(0)} km/h` : pending}</Fact>
            <Fact label="海拔">{w ? `${Math.round(w.elevation)} m` : pending}</Fact>
            <Fact label="画面内建筑">{stats ? `${stats.count} 栋` : '统计中'}</Fact>
            {stats && stats.count > 0 && (
              <>
                <Fact label="其中最高">{Math.round(stats.tallest)} m</Fact>
                <Fact label="高度为估算">{(stats.estimated * 100).toFixed(0)}%</Fact>
              </>
            )}
            <Fact label="坐标" wide>
              {formatCoords(city.center)}
            </Fact>
          </dl>
          <div className="mt-5 leading-relaxed">
            {article.loading && <p className="text-sub">正在读取简介</p>}
            {article.failed && <p className="text-sub">简介暂时读取不到，不影响地图使用。</p>}
            {article.data === null && <p className="text-sub">维基百科没有这座城市的中文简介。</p>}
            {article.data && <p>{article.data.extract}</p>}
          </div>
          <p className="mt-5 text-xs leading-relaxed text-sub">
            天气{' '}
            <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            （CC BY 4.0）
            {article.data && (
              <>
                ，简介{' '}
                <a className="underline" href={article.data.url} target="_blank" rel="noreferrer">
                  维基百科
                </a>
                （CC BY-SA 4.0）
              </>
            )}
            {city.experimental && '。这座城市由搜索得到，建筑数据未经核对。'}
          </p>
        </div>
      </div>
    </aside>
  )
}
