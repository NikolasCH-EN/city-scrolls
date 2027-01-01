import { useText } from '../i18n'
import { abridged, type Signet } from '../poster/signet'

const KINDS: Signet['kind'][] = ['zhu', 'bai']

/** 刻私章：写名字，选朱文还是白文 */
export default function SignetInput({ signet, onChange }: { signet: Signet; onChange: (signet: Signet) => void }) {
  const { t } = useText()
  const carved = abridged(signet.text)
  return (
    <div className="grid gap-2">
      <input
        value={signet.text}
        maxLength={24}
        autoComplete="off"
        aria-label={t.signetLabel}
        placeholder={t.signetHint}
        onChange={(e) => onChange({ ...signet, text: e.target.value })}
        className="w-full min-w-0 rounded-sm bg-fill px-3 py-2 text-base outline-none placeholder:text-sub"
      />
      <p role="status" className="text-xs leading-relaxed text-sub empty:hidden">{carved && t.signetCut(carved)}</p>
      <div role="group" aria-label={t.signetKind} className="flex gap-1">
        {KINDS.map((kind) => (
          <button key={kind} type="button" className="chip flex-1" title={t.signetKinds[kind][1]} aria-pressed={kind === signet.kind} onClick={() => onChange({ ...signet, kind })}>
            {t.signetKinds[kind][0]}
          </button>
        ))}
      </div>
    </div>
  )
}
