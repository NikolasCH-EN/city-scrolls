import { Component, type ReactNode } from 'react'
import { initialLang, TEXT } from '../i18n'

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const t = TEXT[initialLang()]
    return (
      <p role="alert" className="grid h-dvh place-content-center gap-3 text-center">
        {t.crashed}
        <button className="rounded-sm bg-accent px-4 py-2 text-on-accent" onClick={() => location.reload()}>
          {t.reopen}
        </button>
      </p>
    )
  }
}
