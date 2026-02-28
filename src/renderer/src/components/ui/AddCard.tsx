import type { JSX } from 'react'

interface AddCardProps {
  label: string
  onClick?: () => void
}

export function AddCard({ label, onClick }: AddCardProps): JSX.Element {
  return (
    <div
      onClick={onClick}
      className={`bg-canvas border border-border border-dashed p-4 rounded hover:border-primary hover:bg-surface transition-all flex flex-col items-center justify-center min-h-[140px] group ${onClick ? 'cursor-pointer' : ''}`}
    >
      <span className="material-symbols-outlined text-border group-hover:text-primary text-4xl mb-2 transition-colors">
        add
      </span>
      <span className="text-slate-400 group-hover:text-white font-mono text-xs font-bold">
        {label}
      </span>
    </div>
  )
}
