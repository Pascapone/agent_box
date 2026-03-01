import type { JSX } from 'react'
import { Header } from '../components/layout/Header'
import { Button } from '../components/ui/Button'
import { FilterChip } from '../components/ui/FilterChip'
import { SearchInput } from '../components/ui/SearchInput'
import { Table } from '../components/ui/Table'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Chip } from '../components/ui/Chip'

type WorkspaceStatus = 'running' | 'stopped' | 'error' | 'idle'

interface PortMapping {
  hostPort: number
  containerPort: number
  protocol: 'tcp' | 'udp'
}

interface Workspace {
  id: string
  name: string
  description?: string
  status: WorkspaceStatus
  baseImage: string
  uptime?: string
  mcpTools?: string[]
  ports?: PortMapping[]
  layoutPresets?: unknown[]
}

interface WorkspacesPageProps {
  workspaces: Workspace[]
  stoppingIds?: Set<string>
  onConnect: (id: string) => void
  onConnectShell: (id: string) => void
  onStart: (id: string) => void
  onStop: (id: string) => void
  onDelete: (id: string) => void
  onCreate: () => void
  onManageLayout: (id: string) => void
  onRefresh: () => void
}

export function WorkspacesPage({
  workspaces,
  stoppingIds = new Set(),
  onConnect,
  onConnectShell,
  onStart,
  onStop,
  onDelete,
  onCreate,
  onManageLayout,
  onRefresh,
}: WorkspacesPageProps): JSX.Element {
  const runningCount = workspaces.filter((w) => w.status === 'running').length
  const totalCount = workspaces.length

  const getActions = (workspace: Workspace) => {
    switch (workspace.status) {
      case 'running':
        return (
          <>
            <Button
              variant="primary"
              size="sm"
              icon="link"
              onClick={() => onConnect(workspace.id)}
            >
              Connect
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="terminal"
              onClick={() => onConnectShell(workspace.id)}
            >
              Connect Shell
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="stop"
              loading={stoppingIds.has(workspace.id)}
              disabled={stoppingIds.has(workspace.id)}
              onClick={() => onStop(workspace.id)}
            >
              Stop
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="dashboard_customize"
              onClick={() => onManageLayout(workspace.id)}
            >
              Manage Layout
            </Button>
          </>
        )
      case 'stopped':
      case 'idle':
        return (
          <>
            <Button
              variant="primary"
              size="sm"
              icon="play_arrow"
              onClick={() => onStart(workspace.id)}
            >
              {workspace.status === 'stopped' ? 'Start' : 'Wake'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="dashboard_customize"
              onClick={() => onManageLayout(workspace.id)}
            >
              Manage Layout
            </Button>
          </>
        )
      case 'error':
        return (
          <Button
            variant="primary"
            size="sm"
            icon="bug_report"
            onClick={() => onStart(workspace.id)}
          >
            Diagnose
          </Button>
        )
      default:
        return null
    }
  }

  const columns = [
    {
      key: 'id' as const,
      header: 'ID',
      width: '100px',
      render: (value: unknown, row: Workspace) => (
        <span
          className={`font-mono ${row.status === 'error' ? 'text-red-300' : 'text-slate-400'}`}
        >
          {String(value)}
        </span>
      ),
    },
    {
      key: 'name' as const,
      header: 'NAME',
      width: '200px',
      render: (value: unknown, row: Workspace) => (
        <span
          className={`font-bold ${row.status === 'running' ? 'text-primary' : row.status === 'error' ? 'text-red-400' : 'text-slate-400'}`}
        >
          {String(value)}
        </span>
      ),
    },
    {
      key: 'status' as const,
      header: 'STATUS',
      width: '120px',
      render: (value: unknown) => (
        <StatusBadge status={value as WorkspaceStatus} />
      ),
    },
    {
      key: 'uptime' as const,
      header: 'UPTIME',
      width: '100px',
      render: (value: unknown, row: Workspace) => (
        <span
          className={`${row.status === 'error' ? 'text-red-400/50' : 'text-slate-400'}`}
        >
          {value ? String(value) : '--'}
        </span>
      ),
    },
    {
      key: 'mcpTools' as const,
      header: 'MCP_TOOLS',
      render: (value: unknown) => (
        <div className="flex flex-wrap gap-1">
          {(value as string[] | undefined)?.map((tool) => (
            <Chip key={tool} label={tool} />
          ))}
        </div>
      ),
    },
    {
      key: 'ports' as const,
      header: 'PORTS',
      width: '140px',
      render: (value: unknown) => {
        const ports = value as PortMapping[] | undefined
        if (!ports || ports.length === 0) {
          return <span className="text-slate-500">--</span>
        }
        return (
          <div className="flex flex-wrap gap-1">
            {ports.map((port, idx) => (
              <span
                key={idx}
                className="font-mono text-xs bg-slate-700/50 px-1.5 py-0.5 rounded text-slate-300"
              >
                {port.hostPort}:{port.containerPort}/{port.protocol}
              </span>
            ))}
          </div>
        )
      },
    },
    {
      key: 'actions' as const,
      header: 'ACTION',
      width: '200px',
      render: (_: unknown, row: Workspace) => (
        <div className="flex items-center justify-end gap-2">
          {getActions(row)}
          {row.status === 'stopped' && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => onDelete(row.id)}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ]

  const rowClassName = (row: Workspace) =>
    row.status === 'error' ? 'bg-red-900/10' : ''

  return (
    <>
      <Header
        title="WORKSPACES"
        kpis={[
          { label: 'ACTIVE', value: `${runningCount}/${totalCount}`, variant: 'success' },
        ]}
        actions={
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              size="md"
              icon="refresh"
              onClick={onRefresh}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="md"
              icon="add_circle"
              onClick={onCreate}
            >
              Create Workspace
            </Button>
          </div>
        }
      />
      <div className="border-b border-border bg-surface/50 px-6 py-3 flex gap-3 items-center overflow-x-auto no-scrollbar">
        <span className="material-symbols-outlined text-slate-400">
          filter_alt
        </span>
        <div className="h-6 w-px bg-border mx-1" />
        <FilterChip
          label="STATUS"
          icon="tune"
          options={[
            { value: 'all', label: 'All' },
            { value: 'running', label: 'Running' },
            { value: 'stopped', label: 'Stopped' },
            { value: 'error', label: 'Error' },
          ]}
        />
        <FilterChip
          label="IMAGE"
          icon="layers"
          options={[
            { value: 'all', label: 'All' },
            { value: 'node', label: 'Node.js' },
            { value: 'python', label: 'Python' },
          ]}
        />
        <div className="flex-1" />
        <SearchInput placeholder="SEARCH_WORKSPACE..." />
      </div>
      <div className="p-6">
        <Table
          columns={columns}
          data={workspaces}
          rowClassName={rowClassName}
        />
      </div>
    </>
  )
}
