import { useState, type FormEvent } from 'react'
import { saveToken } from '../token'

export default function TokenGate({ onSubmit }: { onSubmit: (token: string) => void }) {
  const [error, setError] = useState('')

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const token = String(new FormData(e.currentTarget).get('token')).trim()
    if (!token.startsWith('pk.')) {
      setError('需要 pk. 开头的公开 token，不要用 sk. 开头的')
      return
    }
    saveToken(token)
    onSubmit(token)
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-6 py-10">
      <h1 className="font-display text-5xl">城市沙盘</h1>
      <form onSubmit={submit} className="mt-10">
        <label htmlFor="token" className="block font-medium">
          Mapbox 公开 token
        </label>
        <p id="token-hint" className="mt-1 text-sub">
          以 pk. 开头，只保存在这个浏览器里。在{' '}
          <a className="underline" href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noreferrer">
            Mapbox 账号页
          </a>
          可以找到。
        </p>
        <div className="mt-4 flex gap-2">
          <input
            id="token"
            name="token"
            type="password"
            autoComplete="off"
            required
            aria-describedby="token-hint"
            className="min-w-0 flex-1 rounded-lg bg-fill px-3 py-2.5"
          />
          <button className="rounded-lg bg-text px-5 font-medium text-surface hover:opacity-85">打开地图</button>
        </div>
        <p role="alert" className="mt-2 min-h-5 text-danger">
          {error}
        </p>
      </form>
    </main>
  )
}
