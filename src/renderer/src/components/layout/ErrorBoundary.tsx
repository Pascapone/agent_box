import React from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
  stack?: string
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: ''
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message,
      stack: error.stack
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep explicit console logging so Electron console forwarding can persist these events.
    console.error('Renderer crashed in ErrorBoundary:', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="min-h-screen bg-slate-950 text-red-300 p-6 font-mono">
        <h1 className="text-lg font-bold mb-3">Renderer Error</h1>
        <p className="text-sm mb-3">Ein Fehler ist im Frontend aufgetreten. Oeffne DevTools mit F12 oder Ctrl+Shift+I.</p>
        <pre className="text-xs whitespace-pre-wrap break-words bg-slate-900 border border-red-900/60 rounded p-3">
          {this.state.message}
          {this.state.stack ? `\n\n${this.state.stack}` : ''}
        </pre>
      </div>
    )
  }
}
