import type { JSX } from 'react'

type Status = 'running' | 'stopped' | 'error' | 'idle'
type DotSize = 'sm' | 'md' | 'lg'

interface StatusDotProps {
  status: Status
  animated?: boolean
  size?: DotSize
}

const statusStyles: Record<Status, { bg: string; border?: string }> = {
  running: { bg: 'bg-primary shadow-glow' },
  stopped: { bg: 'bg-slate-600' },
  error: { bg: 'bg-error shadow-glow-error' },
  idle: { bg: 'bg-transparent', border: 'border border-warning' },
}

const sizeStyles: Record<DotSize, string> = {
  sm: 'w-1.5 h-1.5',
  md: 'w-2 h-2',
  lg: 'w-3 h-3',
}

const animationStyles: Record<Status, string> = {
  running: 'animate-pulse',
  stopped: '',
  error: 'animate-ping',
  idle: '',
}

export function StatusDot({
  status,
  animated = true,
  size = 'md',
}: StatusDotProps): JSX.Element {
  const { bg, border } = statusStyles[status]
  const animation = animated ? animationStyles[status] : ''

  return (
    <div
      className={`rounded-full ${sizeStyles[size]} ${bg} ${border || ''} ${animation}`}
    />
  )
}
