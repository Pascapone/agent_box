import type { JSX } from 'react'

interface InputProps {
  label?: string
  placeholder?: string
  value?: string
  type?: 'text' | 'password' | 'number'
  disabled?: boolean
  error?: string
  min?: number
  max?: number
  onChange?: (value: string) => void
  onBlur?: () => void
}

export function Input({
  label,
  placeholder,
  value = '',
  type = 'text',
  disabled = false,
  error,
  min,
  max,
  onChange,
  onBlur,
}: InputProps): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-xs font-mono text-slate-400 uppercase tracking-wider">
          {label}
        </label>
      )}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={() => onBlur?.()}
        placeholder={placeholder}
        disabled={disabled}
        min={min}
        max={max}
        className={`bg-elevated border rounded px-3 py-2 text-sm font-mono text-white placeholder-slate-500 focus:outline-none transition-colors ${
          error
            ? 'border-error focus:border-error'
            : 'border-border focus:border-primary/50'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      />
      {error && <span className="text-xs text-error font-mono">{error}</span>}
    </div>
  )
}
