import type { JSX } from 'react'

interface FilterOption {
  value: string
  label: string
}

interface FilterChipProps {
  label: string
  value?: string
  icon?: string
  options?: FilterOption[]
  onSelect?: (value: string) => void
}

export function FilterChip({
  label,
  value,
  icon,
  options,
  onSelect,
}: FilterChipProps): JSX.Element {
  const hasOptions = options && options.length > 0
  const displayText = value ? `${label}: ${value.toUpperCase()}` : label

  const handleClick = () => {
    if (!hasOptions || !onSelect) return
    const currentIndex = options.findIndex((o) => o.value === value)
    const nextIndex = (currentIndex + 1) % options.length
    onSelect(options[nextIndex].value)
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="group flex items-center gap-2 px-3 py-1.5 bg-canvas border border-border hover:border-primary/50 rounded text-xs font-mono text-slate-400 hover:text-white transition-all whitespace-nowrap"
    >
      {icon && (
        <span className="material-symbols-outlined text-sm">{icon}</span>
      )}
      {displayText}
      {hasOptions && (
        <span className="material-symbols-outlined text-sm">
          arrow_drop_down
        </span>
      )}
    </button>
  )
}
