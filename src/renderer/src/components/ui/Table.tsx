import type { JSX } from 'react'

interface TableColumn<T> {
  key: string
  header: string
  width?: string
  render?: (value: unknown, row: T) => React.ReactNode
}

interface TableProps<T> {
  columns: TableColumn<T>[]
  data: T[]
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string
}

export function Table<T>({
  columns,
  data,
  onRowClick,
  rowClassName,
}: TableProps<T>): JSX.Element {
  return (
    <div className="rounded border border-border bg-surface overflow-hidden">
      <div className="overflow-auto max-h-[calc(100vh-280px)]">
        <table className="w-full text-left border-collapse">
          <thead className="bg-canvas border-b border-border text-xs uppercase font-mono text-slate-400 tracking-wider sticky top-0 z-10">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="px-6 py-4 font-medium border-r border-border last:border-r-0"
                  style={{ width: col.width }}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm font-mono">
            {data.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                onClick={() => onRowClick?.(row)}
                className={`group hover:bg-white/5 transition-colors ${rowClassName?.(row) || ''} ${onRowClick ? 'cursor-pointer' : ''}`}
              >
                {columns.map((col) => {
                  const value = (row as Record<string, unknown>)[col.key]
                  return (
                    <td
                      key={col.key}
                      className="px-6 py-4 border-r border-border last:border-r-0"
                    >
                      {col.render ? col.render(value, row) : String(value ?? '')}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
