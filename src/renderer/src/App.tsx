import { useCallback, useEffect, useMemo, useState } from 'react'
import type { JSX } from 'react'
import type {
  IpcApi,
  IpcResult,
  McpTool,
  Settings,
  Workspace,
  WorkspacePortAvailability,
  WorkspacePortMapping
} from '../../shared/contracts'
import { MainLayout } from './components/layout/MainLayout'
import { Sidebar } from './components/layout/Sidebar'
import { Footer } from './components/layout/Footer'
import { WorkspacesPage } from './pages/WorkspacesPage'
import { McpToolsPage } from './pages/McpToolsPage'
import { SettingsPage } from './pages/SettingsPage'
import { Button } from './components/ui/Button'
import { Input } from './components/ui/Input'

type PageId = 'workspaces' | 'mcp-tools' | 'settings'

type UiSettings = {
  dockerStatus: 'running' | 'stopped' | 'error'
  vscodePath: string
  vscodeAutoDetect: boolean
  defaultBaseImage: string
  defaultWorkspacePath: string
}

type UiMcpTool = {
  id: string
  name: string
  description?: string
  status: 'active' | 'idle' | 'error'
  icon?: string
  load?: number
  quota?: number
}

type CreatePortInput = {
  hostPort: string
  containerPort: string
  protocol: 'tcp' | 'udp'
}

const navItems = [
  { id: 'workspaces' as const, label: 'Workspaces', icon: 'hard_drive' },
  { id: 'mcp-tools' as const, label: 'MCP Tools', icon: 'memory' },
  { id: 'settings' as const, label: 'Settings', icon: 'settings' }
]

function getApi(): IpcApi {
  if (!window.appApi) {
    throw new Error('IPC bridge is not available. Please restart the app.')
  }

  return window.appApi
}

function unwrap<T>(result: IpcResult<T>): T {
  if (result.ok) {
    return result.data
  }

  throw new Error(result.error.userMessage)
}

function mapSettings(settings: Settings): UiSettings {
  return {
    dockerStatus: settings.dockerStatus === 'healthy' ? 'running' : 'error',
    vscodePath: settings.vscodePath ?? '',
    vscodeAutoDetect: settings.vscodeAutoDetect,
    defaultBaseImage: settings.defaultBaseImage,
    defaultWorkspacePath: settings.defaultWorkspacePath
  }
}

function mapMcpTool(tool: McpTool): UiMcpTool {
  const numericQuota = tool.quota ? Number.parseInt(tool.quota, 10) : undefined

  return {
    id: tool.id,
    name: tool.name,
    description: `${tool.command} ${tool.args.join(' ')}`.trim(),
    status: tool.status === 'running' ? 'active' : tool.status === 'stopped' ? 'idle' : 'error',
    quota: Number.isNaN(numericQuota) ? undefined : numericQuota
  }
}

export function App(): JSX.Element {
  const [currentPage, setCurrentPage] = useState<PageId>('workspaces')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [mcpTools, setMcpTools] = useState<UiMcpTool[]>([])
  const [settings, setSettings] = useState<UiSettings>({
    dockerStatus: 'stopped',
    vscodePath: '',
    vscodeAutoDetect: true,
    defaultBaseImage: 'ubuntu:22.04',
    defaultWorkspacePath: 'C:\\agent-workspaces'
  })
  const [busy, setBusy] = useState(false)
  const [busyMessage, setBusyMessage] = useState<string | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [stoppingIds, setStoppingIds] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createBaseImage, setCreateBaseImage] = useState('ubuntu:22.04')
  const [createPorts, setCreatePorts] = useState<CreatePortInput[]>([])
  const [createPortAvailability, setCreatePortAvailability] = useState<WorkspacePortAvailability[] | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')

  const [mcpOpen, setMcpOpen] = useState(false)
  const [mcpName, setMcpName] = useState('')
  const [mcpCommand, setMcpCommand] = useState('echo')

  const runAction = useCallback(async (action: () => Promise<void>, options?: { busyMessage?: string }) => {
    try {
      setBusy(true)
      setBusyMessage(options?.busyMessage ?? null)
      setLastError(null)
      await action()
    } catch (error: unknown) {
      setLastError(error instanceof Error ? error.message : 'Unknown error')
    } finally {
      setBusy(false)
      setBusyMessage(null)
    }
  }, [])

  const refreshWorkspaces = useCallback(async () => {
    const data = unwrap(await getApi().workspace.list())
    setWorkspaces(data)
  }, [])

  const refreshMcpTools = useCallback(async () => {
    const data = unwrap(await getApi().mcpTool.list())
    setMcpTools(data.map(mapMcpTool))
  }, [])

  const refreshSettings = useCallback(async () => {
    const data = unwrap(await getApi().settings.get())
    setSettings(mapSettings(data))
  }, [])

  useEffect(() => {
    void runAction(async () => {
      await Promise.all([refreshWorkspaces(), refreshMcpTools(), refreshSettings()])
    })
  }, [refreshMcpTools, refreshSettings, refreshWorkspaces, runAction])

  const footerState = useMemo(() => {
    if (lastError) {
      return {
        status: 'error' as const,
        statusText: `ERROR: ${lastError}`
      }
    }

    return {
      status: busy ? ('warning' as const) : ('nominal' as const),
      statusText: busy ? `SYSTEM_STATUS: ${busyMessage ?? 'BUSY'}` : 'SYSTEM_STATUS: NOMINAL'
    }
  }, [busy, busyMessage, lastError])

  const openCreateWorkspace = () => {
    setCreateName('')
    setCreateBaseImage(settings.defaultBaseImage || 'ubuntu:22.04')
    setCreatePorts([])
    setCreatePortAvailability(null)
    setCreateOpen(true)
  }

  const parseCreatePorts = (): WorkspacePortMapping[] => {
    const mapped: WorkspacePortMapping[] = []
    for (let index = 0; index < createPorts.length; index += 1) {
      const entry = createPorts[index]
      const host = entry.hostPort.trim()
      const container = entry.containerPort.trim()

      if (host.length === 0 && container.length === 0) {
        continue
      }

      if (host.length === 0 || container.length === 0) {
        throw new Error(`Port row ${index + 1} requires both host and container port.`)
      }

      const hostPort = Number.parseInt(host, 10)
      const containerPort = Number.parseInt(container, 10)
      if (!Number.isInteger(hostPort) || !Number.isInteger(containerPort)) {
        throw new Error(`Port row ${index + 1} must contain integer ports.`)
      }

      if (hostPort < 0 || hostPort > 65535 || containerPort < 0 || containerPort > 65535) {
        throw new Error(`Port row ${index + 1}: ports must be between 0 and 65535.`)
      }

      mapped.push({
        hostPort,
        containerPort,
        protocol: entry.protocol
      })
    }

    return mapped
  }

  const checkPortAvailability = async (ports: WorkspacePortMapping[]): Promise<WorkspacePortAvailability[]> => {
    const availability = unwrap(await getApi().workspace.portAvailability({ ports }))
    setCreatePortAvailability(availability)
    return availability
  }

  const submitCreateWorkspace = () => {
    setCreating(true)
    runAction(async () => {
      if (!createName.trim()) {
        throw new Error('Workspace name is required.')
      }

      if (!createBaseImage.trim()) {
        throw new Error('Base image is required.')
      }

      const ports = parseCreatePorts()
      const availability = await checkPortAvailability(ports)
      const blocked = availability.filter((item) => !item.available)
      if (blocked.length > 0) {
        const firstBlocked = blocked[0]
        throw new Error(`Port ${firstBlocked.hostPort}/${firstBlocked.protocol} is not available.`)
      }

      unwrap(await getApi().workspace.create({
        name: createName.trim(),
        baseImage: createBaseImage.trim(),
        ports
      }))
      setCreateOpen(false)
      await refreshWorkspaces()
    }, { busyMessage: 'PREPARING IMAGE (PULL IF MISSING)' })
      .finally(() => setCreating(false))
  }

  const addCreatePortRow = () => {
    setCreatePorts((current) => [
      ...current,
      { hostPort: '', containerPort: '', protocol: 'tcp' }
    ])
    setCreatePortAvailability(null)
  }

  const removeCreatePortRow = (index: number) => {
    setCreatePorts((current) => current.filter((_, rowIndex) => rowIndex !== index))
    setCreatePortAvailability(null)
  }

  const updateCreatePortRow = (index: number, patch: Partial<CreatePortInput>) => {
    setCreatePorts((current) =>
      current.map((entry, rowIndex) => (rowIndex === index ? { ...entry, ...patch } : entry))
    )
    setCreatePortAvailability(null)
  }

  const runPortPreflight = () => {
    void runAction(async () => {
      const ports = parseCreatePorts()
      await checkPortAvailability(ports)
    })
  }

  const startWorkspace = (id: string) => {
    void runAction(async () => {
      unwrap(await getApi().workspace.start(id))
      await refreshWorkspaces()
    })
  }

  const stopWorkspace = (id: string) => {
    setStoppingIds((current) => new Set(current).add(id))
    void runAction(async () => {
      unwrap(await getApi().workspace.stop(id))
      setStoppingIds((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
      await refreshWorkspaces()
    })
  }

  const connectWorkspace = (id: string) => {
    void runAction(async () => {
      unwrap(await getApi().workspace.connect(id))
    })
  }

  const connectWorkspaceShell = (id: string) => {
    void runAction(async () => {
      unwrap(await getApi().workspace.connectShell(id))
    })
  }

  const openDeleteWorkspace = (id: string) => {
    const workspace = workspaces.find((item) => item.id === id)
    if (!workspace) {
      setLastError('Workspace not found.')
      return
    }

    setDeleteTarget({ id: workspace.id, name: workspace.name })
    setDeleteConfirmation('')
    setDeleteOpen(true)
  }

  const submitDeleteWorkspace = () => {
    void runAction(async () => {
      if (!deleteTarget) {
        return
      }

      if (deleteConfirmation.trim() !== deleteTarget.name) {
        throw new Error('Delete confirmation must match workspace name exactly.')
      }

      unwrap(await getApi().workspace.delete({ id: deleteTarget.id, confirmationName: deleteConfirmation.trim() }))
      setDeleteOpen(false)
      setDeleteTarget(null)
      await refreshWorkspaces()
    })
  }

  const openMcpDialog = () => {
    setMcpName('')
    setMcpCommand('echo')
    setMcpOpen(true)
  }

  const submitMcpCreate = () => {
    void runAction(async () => {
      if (!mcpName.trim()) {
        throw new Error('MCP tool name is required.')
      }

      if (!mcpCommand.trim()) {
        throw new Error('MCP command is required.')
      }

      unwrap(await getApi().mcpTool.create({ name: mcpName.trim(), command: mcpCommand.trim(), args: [] }))
      setMcpOpen(false)
      await refreshMcpTools()
    })
  }

  const clickMcpTool = (id: string) => {
    void runAction(async () => {
      const tool = mcpTools.find((item) => item.id === id)
      if (!tool) {
        return
      }

      const nextStatus = tool.status === 'active' ? 'stopped' : 'running'
      unwrap(await getApi().mcpTool.update({ id, status: nextStatus }))
      await refreshMcpTools()
    })
  }

  const updateSettings = (updates: Partial<UiSettings>) => {
    void runAction(async () => {
      const payload = {
        vscodePath: updates.vscodePath,
        vscodeAutoDetect: updates.vscodeAutoDetect,
        defaultBaseImage: updates.defaultBaseImage,
        defaultWorkspacePath: updates.defaultWorkspacePath
      }
      unwrap(await getApi().settings.update(payload))
      await refreshSettings()
    })
  }

  const refreshDocker = () => {
    void runAction(async () => {
      unwrap(await getApi().docker.healthCheck())
      await refreshSettings()
    })
  }

  const detectVscode = () => {
    void runAction(async () => {
      unwrap(await getApi().settings.detectVscodePath())
      await refreshSettings()
    })
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'workspaces':
        return (
          <WorkspacesPage
            workspaces={workspaces}
            stoppingIds={stoppingIds}
            onConnect={connectWorkspace}
            onConnectShell={connectWorkspaceShell}
            onStart={startWorkspace}
            onStop={stopWorkspace}
            onDelete={openDeleteWorkspace}
            onCreate={openCreateWorkspace}
            onRefresh={() => void runAction(refreshWorkspaces)}
          />
        )
      case 'mcp-tools':
        return (
          <McpToolsPage
            tools={mcpTools}
            onAddTool={openMcpDialog}
            onToolClick={clickMcpTool}
          />
        )
      case 'settings':
        return (
          <SettingsPage
            settings={settings}
            onUpdate={updateSettings}
            onRefreshDocker={refreshDocker}
            onDetectVscode={detectVscode}
          />
        )
      default:
        return null
    }
  }

  return (
    <>
      <MainLayout
        sidebar={
          <Sidebar
            items={navItems}
            activeId={currentPage}
            onItemClick={(id) => setCurrentPage(id as PageId)}
          />
        }
        footer={
          <Footer
            status={footerState.status}
            statusText={footerState.statusText}
            version="V.1.0.0-STABLE"
          />
        }
      >
        {renderPage()}
      </MainLayout>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-surface border border-border rounded p-5 space-y-4">
            <h3 className="text-white text-sm font-mono font-bold">CREATE_WORKSPACE</h3>
            <Input label="Workspace Name" value={createName} onChange={setCreateName} />
            <Input label="Base Image" value={createBaseImage} onChange={setCreateBaseImage} />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Port Mappings</span>
                <Button variant="secondary" size="sm" onClick={addCreatePortRow}>Add Port</Button>
              </div>
              {createPorts.length === 0 && (
                <p className="text-xs text-slate-500 font-mono">No ports configured.</p>
              )}
              {createPorts.map((entry, index) => (
                <div key={`create-port-${index}`} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-4">
                    <Input
                      label="Host Port"
                      type="number"
                      value={entry.hostPort}
                      min={0}
                      max={65535}
                      onChange={(value) => updateCreatePortRow(index, { hostPort: value })}
                    />
                  </div>
                  <div className="col-span-4">
                    <Input
                      label="Container Port"
                      type="number"
                      value={entry.containerPort}
                      min={0}
                      max={65535}
                      onChange={(value) => updateCreatePortRow(index, { containerPort: value })}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs font-mono text-slate-400 uppercase tracking-wider">Protocol</label>
                    <select
                      value={entry.protocol}
                      onChange={(event) => updateCreatePortRow(index, { protocol: event.target.value as 'tcp' | 'udp' })}
                      className="w-full mt-1 bg-elevated border border-border rounded px-2 py-2 text-sm font-mono text-white focus:outline-none focus:border-primary/50"
                    >
                      <option value="tcp">TCP</option>
                      <option value="udp">UDP</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <Button variant="destructive" size="sm" onClick={() => removeCreatePortRow(index)}>
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              {createPorts.length > 0 && (
                <div className="flex items-center justify-end">
                  <Button variant="secondary" size="sm" onClick={runPortPreflight}>
                    Check Ports
                  </Button>
                </div>
              )}
              {createPortAvailability && (
                <div className="space-y-1">
                  {createPortAvailability.map((item, index) => (
                    <p
                      key={`port-availability-${index}`}
                      className={`text-xs font-mono ${item.available ? 'text-primary' : 'text-error'}`}
                    >
                      {item.available
                        ? `OK ${item.hostPort}:${item.containerPort}/${item.protocol}`
                        : `BLOCKED ${item.hostPort}:${item.containerPort}/${item.protocol} (${item.reason})`}
                    </p>
                  ))}
                </div>
              )}
              {busyMessage === 'PREPARING IMAGE (PULL IF MISSING)' && (
                <p className="text-xs text-primary font-mono">Image check in progress. Missing images are pulled automatically.</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" disabled={creating} onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={creating} disabled={creating} onClick={submitCreateWorkspace}>Create</Button>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-surface border border-border rounded p-5 space-y-4">
            <h3 className="text-white text-sm font-mono font-bold">DELETE_WORKSPACE</h3>
            <p className="text-slate-300 text-xs font-mono">
              Type <span className="text-white">{deleteTarget.name}</span> to confirm deletion.
            </p>
            <Input label="Confirmation" value={deleteConfirmation} onChange={setDeleteConfirmation} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={deleteConfirmation.trim() !== deleteTarget.name}
                onClick={submitDeleteWorkspace}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}

      {mcpOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-surface border border-border rounded p-5 space-y-4">
            <h3 className="text-white text-sm font-mono font-bold">MOUNT_TOOL</h3>
            <Input label="Tool Name" value={mcpName} onChange={setMcpName} />
            <Input label="Command" value={mcpCommand} onChange={setMcpCommand} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMcpOpen(false)}>Cancel</Button>
              <Button variant="primary" onClick={submitMcpCreate}>Mount</Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
