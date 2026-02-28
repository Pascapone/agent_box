import type { JSX } from 'react'

interface MainLayoutProps {
  children: React.ReactNode
  sidebar?: React.ReactNode
  header?: React.ReactNode
  footer?: React.ReactNode
}

export function MainLayout({
  children,
  sidebar,
  header,
  footer,
}: MainLayoutProps): JSX.Element {
  return (
    <div className="h-screen flex bg-canvas overflow-hidden">
      <div className="scanline" />
      {sidebar}
      <main className="flex-1 flex flex-col min-w-0 relative z-40 overflow-hidden">
        {header}
        <div className="flex-1 overflow-auto">{children}</div>
        {footer}
      </main>
    </div>
  )
}
