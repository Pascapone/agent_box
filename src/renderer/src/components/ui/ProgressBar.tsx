import type { JSX } from 'react'

interface ProgressBarProps {
  value: number
  variant?: 'success' | 'warning' | 'error'
  label?: string
}

const variantColors: Record<string, string> = {
  success: 'bg-primary',
  warning: 'bg-warning',
  error: 'bg-error',
}

export function ProgressBar({
  value,
  variant = 'success',
  label = 'LOAD',
}: ProgressBarProps): JSX.Element {
  const clampedValue = Math.min(100, Math.max(0, value))

  return (
    <div className="w-full">
      <div className="w-full bg-canvas h-1 rounded overflow-hidden">
        <div
          className={`${variantColors[variant]} h-full transition-all`}
          style={{ width: `${clampedValue}%` }}
        />
      </div>
      <div className="flex justify-between mt-1 text-[10px] font-mono text-slate-400">
        <span>{label}</span>
        <span>{clampedValue}%</span>
      </div>
    </div>
  )
}
