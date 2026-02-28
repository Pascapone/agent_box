import type { JSX } from 'react'

type ChipVariant = 'default' | 'success' | 'warning' | 'error'

interface ChipProps {
  label: string
  variant?: ChipVariant
}

const variantStyles: Record<ChipVariant, string> = {
  default: 'text-slate-400 border-border',
  success: 'text-primary border-primary/30',
  warning: 'text-warning border-warning/30',
  error: 'text-error border-error/30',
}

export function Chip({
  label,
  variant = 'default',
}: ChipProps): JSX.Element {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded bg-canvas border text-[10px] font-mono ${variantStyles[variant]}`}
    >
      {label}
    </span>
  )
}
