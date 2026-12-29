import { Component, type ReactNode } from 'react'

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <p role="alert" className="grid h-dvh place-content-center gap-3 text-center">
        页面出错了
        <button className="rounded-lg bg-text px-4 py-2 text-surface" onClick={() => location.reload()}>
          重新打开
        </button>
      </p>
    )
  }
}
