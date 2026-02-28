import type { JSX } from 'react'

interface FooterProps {
  status?: 'nominal' | 'warning' | 'error'
  statusText?: string
  uptime?: string
  version?: string
  networkInfo?: string
}

const statusColors: Record<string, { dot: string; text: string }> = {
  nominal: { dot: 'bg-primary', text: 'text-slate-400' },
  warning: { dot: 'bg-warning', text: 'text-warning' },
  error: { dot: 'bg-error animate-pulse', text: 'text-error' },
}

export function Footer({
  status = 'nominal',
  statusText = 'SYSTEM_STATUS: NOMINAL',
  uptime,
  version = 'V.1.0.0-STABLE',
  networkInfo,
}: FooterProps): JSX.Element {
  const colors = statusColors[status]

  return (
    <footer className="h-8 border-t border-border bg-canvas flex items-center justify-between px-4 text-[10px] font-mono text-slate-400 z-20">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
          {statusText}
        </span>
        {uptime && (
          <>
            <span className="hidden sm:inline">|</span>
            <span className="hidden sm:inline">UPTIME: {uptime}</span>
          </>
        )}
      </div>
      <div className="flex items-center gap-4">
        {networkInfo && <span>{networkInfo}</span>}
        {networkInfo && <span className="hidden sm:inline">|</span>}
        <span>{version}</span>
      </div>
    </footer>
  )
}
