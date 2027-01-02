import type { ButtonHTMLAttributes } from 'react'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  picture: string // public/cards 里的图
  name: string
  note?: string
}

/** 一张小画片：看图选画法、选玩法 */
export default function Card({ picture, name, note, ...rest }: Props) {
  return (
    <button {...rest} className="card">
      <img src={cardOf(picture)} alt="" width={320} height={200} />
      <span>{name}</span>
      {note && <small>{note}</small>}
    </button>
  )
}
export const cardOf = (picture: string) => `${import.meta.env.BASE_URL}cards/${picture}.webp`
