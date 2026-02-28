import type { JSX } from 'react'

interface Kpi {
  label: string
  value: string
  variant?: 'default' | 'success' | 'warning' | 'error'
}

interface HeaderProps {
  title: string
  subtitle?: string
  kpis?: Kpi[]
  actions?: React.ReactNode
}

const kpiVariantColors: Record<string, string> = {
  default: 'text-slate-400',
  success: 'text-primary',
  warning: 'text-warning',
  error: 'text-error',
}

export function Header({
  title,
  subtitle,
  kpis,
  actions,
}: HeaderProps): JSX.Element {
  return (
    <header className="h-16 border-b border-border flex items-center justify-between px-6 bg-canvas/95 backdrop-blur z-20">
      <div className="flex flex-col">
        <h2 className="text-xl font-mono font-bold text-white tracking-tight">
          {title}
        </h2>
        {kpis && kpis.length > 0 ? (
          <div className="flex items-center gap-4 text-xs font-mono text-slate-400">
            {kpis.map((kpi, index) => (
              <span key={kpi.label}>
                {kpi.label}:{' '}
                <span className={kpiVariantColors[kpi.variant || 'default']}>
                  {kpi.value}
                </span>
                {index < kpis.length - 1 && (
                  <span className="ml-4 text-border">|</span>
                )}
              </span>
            ))}
          </div>
        ) : subtitle ? (
          <p className="text-xs font-mono text-slate-400">{subtitle}</p>
        ) : null}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </header>
  )
}
