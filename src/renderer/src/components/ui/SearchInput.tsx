import type { JSX } from 'react'

interface SearchInputProps {
  placeholder?: string
  value?: string
  onChange?: (value: string) => void
}

export function SearchInput({
  placeholder = 'SEARCH_QUERY...',
  value = '',
  onChange,
}: SearchInputProps): JSX.Element {
  return (
    <div className="flex items-center bg-canvas border border-border rounded px-2 py-1.5 max-w-[200px]">
      <span className="material-symbols-outlined text-slate-400 text-sm">
        search
      </span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="bg-transparent border-none text-xs font-mono text-white focus:outline-none placeholder-slate-400/50 w-full pl-2"
      />
    </div>
  )
}
