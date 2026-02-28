import type { JSX } from 'react'
import { StatusDot } from './StatusDot'

type Status = 'running' | 'stopped' | 'error' | 'idle'

interface StatusBadgeProps {
  status: Status
  label?: string
  showDot?: boolean
}

const labelMap: Record<Status, string> = {
  running: 'RUNNING',
  stopped: 'STOPPED',
  error: 'ERROR',
  idle: 'IDLE',
}

const colorMap: Record<Status, string> = {
  running: 'text-primary',
  stopped: 'text-slate-500',
  error: 'text-error',
  idle: 'text-warning',
}

export function StatusBadge({
  status,
  label,
  showDot = true,
}: StatusBadgeProps): JSX.Element {
  return (
    <div className="flex items-center gap-2">
      {showDot && <StatusDot status={status} />}
      <span className={`text-xs font-bold font-mono ${colorMap[status]}`}>
        {label || labelMap[status]}
      </span>
    </div>
  )
}
