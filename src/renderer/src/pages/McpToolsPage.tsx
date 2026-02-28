import type { JSX } from 'react'
import { Header } from '../components/layout/Header'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { AddCard } from '../components/ui/AddCard'

type ToolStatus = 'active' | 'idle' | 'error'

interface McpTool {
  id: string
  name: string
  description?: string
  status: ToolStatus
  icon?: string
  load?: number
  quota?: number
}

interface McpToolsPageProps {
  tools: McpTool[]
  onAddTool: () => void
  onToolClick: (id: string) => void
}

const iconMap: Record<string, string> = {
  postgres: 'database',
  openai: 'api',
  filesystem: 'folder_open',
  browser: 'public',
  git: 'source',
  default: 'extension',
}

const statusMap: Record<ToolStatus, 'running' | 'idle' | 'error'> = {
  active: 'running',
  idle: 'idle',
  error: 'error',
}

const badgeMap: Record<ToolStatus, string> = {
  active: 'ACTIVE',
  idle: 'IDLE',
  error: 'ERROR',
}

export function McpToolsPage({
  tools,
  onAddTool,
  onToolClick,
}: McpToolsPageProps): JSX.Element {
  const activeCount = tools.filter((t) => t.status === 'active').length

  return (
    <>
      <Header
        title="MCP_TOOLS"
        kpis={[
          { label: 'ACTIVE', value: `${activeCount}/${tools.length}`, variant: 'success' },
        ]}
        actions={
          <Button variant="primary" size="md" icon="add_circle" onClick={onAddTool}>
            Mount Tool
          </Button>
        }
      />
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white text-sm font-mono font-bold tracking-tight flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-lg">
              memory
            </span>
            TOOL_REGISTRY
          </h3>
          <div className="h-px bg-border flex-1 ml-4" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {tools.map((tool) => (
            <Card
              key={tool.id}
              title={tool.name}
              subtitle={tool.description}
              icon={tool.icon || iconMap[tool.id] || iconMap.default}
              status={statusMap[tool.status]}
              statusBadge={badgeMap[tool.status]}
              progress={tool.load ?? tool.quota}
              progressLabel={tool.load !== undefined ? 'LOAD' : 'QUOTA'}
              progressVariant={
                tool.status === 'error'
                  ? 'error'
                  : tool.status === 'idle'
                    ? 'warning'
                    : 'success'
              }
              onClick={() => onToolClick(tool.id)}
            />
          ))}
          <AddCard label="MOUNT_NEW_TOOL" onClick={onAddTool} />
        </div>
      </div>
    </>
  )
}
