import { reloadStyle } from '../map/scene'
import { clearToken, tokenIsBuiltIn } from '../token'

export default function ErrorNotice({ message }: { message: string }) {
  function changeToken() {
    clearToken()
    location.reload()
  }

  return (
    <div role="alert" className="flex items-center gap-1 rounded-xl bg-surface py-1.5 pr-1.5 pl-4 shadow-lift">
      <span className="mr-2 text-danger">{message}</span>
      <button className="shrink-0 rounded-lg px-3 py-1.5 font-medium hover:bg-fill" onClick={reloadStyle}>
        重试
      </button>
      {!tokenIsBuiltIn && (
        <button className="shrink-0 rounded-lg px-3 py-1.5 font-medium hover:bg-fill" onClick={changeToken}>
          更换 token
        </button>
      )}
    </div>
  )
}
