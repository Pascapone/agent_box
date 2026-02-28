import type { JSX } from 'react'
import { StatusBadge } from './StatusBadge'
import { ProgressBar } from './ProgressBar'

type Status = 'running' | 'stopped' | 'error' | 'idle'

interface CardProps {
  title: string
  subtitle?: string
  icon?: string
  statusBadge?: string
  status?: Status
  progress?: number
  progressLabel?: string
  progressVariant?: 'success' | 'warning' | 'error'
  children?: React.ReactNode
  onClick?: () => void
}

export function Card({
  title,
  subtitle,
  icon,
  statusBadge,
  status = 'running',
  progress,
  progressLabel = 'LOAD',
  progressVariant = 'success',
  children,
  onClick,
}: CardProps): JSX.Element {
  return (
    <div
      onClick={onClick}
      className={`bg-surface border border-border p-4 rounded hover:border-primary/50 transition-all ${onClick ? 'cursor-pointer' : ''} group`}
    >
      <div className="flex justify-between items-start mb-3">
        {icon && (
          <span className="material-symbols-outlined text-slate-400 group-hover:text-primary">
            {icon}
          </span>
        )}
        {statusBadge && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
              status === 'running'
                ? 'text-primary bg-primary/10'
                : status === 'idle'
                  ? 'text-warning bg-warning/10'
                  : status === 'error'
                    ? 'text-error bg-error/10'
                    : 'text-slate-400 bg-slate-400/10'
            }`}
          >
            {statusBadge}
          </span>
        )}
      </div>
      <h4 className="text-white font-mono text-sm font-bold mb-1">{title}</h4>
      {subtitle && (
        <p className="text-slate-400 text-xs font-mono mb-3">{subtitle}</p>
      )}
      {typeof progress === 'number' && (
        <ProgressBar
          value={progress}
          variant={progressVariant}
          label={progressLabel}
        />
      )}
      {children}
    </div>
  )
}
