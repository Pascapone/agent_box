import type { JSX } from 'react'

interface NavItem {
  id: string
  label: string
  icon: string
}

interface SidebarProps {
  items: NavItem[]
  activeId: string
  onItemClick: (id: string) => void
  userName?: string
  userStatus?: 'online' | 'offline'
}

export function Sidebar({
  items,
  activeId,
  onItemClick,
  userName,
  userStatus = 'online',
}: SidebarProps): JSX.Element {
  return (
    <aside className="w-20 lg:w-64 flex-shrink-0 border-r border-border bg-canvas flex flex-col justify-between z-40 relative">
      <div className="flex flex-col h-full">
        <div className="h-16 flex items-center justify-center lg:justify-start lg:px-6 border-b border-border">
          <div className="size-8 rounded bg-primary flex items-center justify-center shrink-0 shadow-glow">
            <span className="material-symbols-outlined text-black font-bold text-xl">
              terminal
            </span>
          </div>
          <div className="hidden lg:flex flex-col ml-3">
            <h1 className="text-primary font-mono font-bold text-lg leading-none tracking-tighter">
              AGENT_BOX
            </h1>
            <span className="text-slate-400 text-[10px] font-mono mt-1">
              SYS.V.1.0.0
            </span>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-6 flex flex-col gap-2 px-3">
          {items.map((item) => {
            const isActive = item.id === activeId
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onItemClick(item.id)}
                className={`group flex items-center gap-3 px-3 py-3 rounded transition-all border ${
                  isActive
                    ? 'bg-surface border-primary/20 hover:border-primary text-primary'
                    : 'border-transparent hover:bg-surface hover:border-border text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className={`material-symbols-outlined ${isActive ? 'text-primary' : 'text-slate-400 group-hover:text-slate-200'}`}
                >
                  {item.icon}
                </span>
                <span
                  className={`hidden lg:block text-sm font-mono font-medium ${isActive ? 'text-primary' : ''}`}
                >
                  {item.label}
                </span>
              </button>
            )
          })}
        </nav>
        <div className="p-4 border-t border-border">
          <div className="flex items-center gap-3">
            <div className="size-10 bg-surface rounded border border-border flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-slate-400">
                person
              </span>
            </div>
            <div className="hidden lg:flex flex-col overflow-hidden">
              <span className="text-xs font-mono text-white truncate">
                {userName || 'ADMIN_USER'}
              </span>
              <span className="text-[10px] font-mono truncate flex items-center gap-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${userStatus === 'online' ? 'bg-primary animate-pulse' : 'bg-slate-500'}`}
                />
                <span
                  className={userStatus === 'online' ? 'text-primary' : 'text-slate-400'}
                >
                  {userStatus === 'online' ? 'ONLINE' : 'OFFLINE'}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
