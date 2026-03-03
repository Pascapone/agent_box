import { useCallback, useEffect, useMemo, useState } from 'react'
import type { JSX } from 'react'
import type {
  IpcApi,
  IpcResult,
  BackendDebugInfo,
  LayoutCloseAllResult,
  LayoutLoadResult,
  LayoutManagedWindowScope,
  LayoutPresetSummary,
  McpTool,
  RawWindowDebugEntry,
  RawWindowDebugDiagnostic,
  RawWindowDebugSnapshot,
  Settings,
  WindowInventoryEntry,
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

function normalizeRawDebugSnapshot(raw: unknown): RawWindowDebugSnapshot {
  if (Array.isArray(raw)) {
    return {
      entries: raw as RawWindowDebugEntry[],
      diagnostic: {
        count: raw.length,
        strategy: 'legacy-array-shape'
      }
    }
  }

  if (!raw || typeof raw !== 'object') {
    return {
      entries: [],
      diagnostic: {
        count: 0,
        strategy: 'invalid-debug-shape'
      }
    }
  }

  const obj = raw as Record<string, unknown>
  const entries = Array.isArray(obj.entries) ? (obj.entries as RawWindowDebugEntry[]) : []
  const diagnosticRaw = obj.diagnostic

  if (diagnosticRaw && typeof diagnosticRaw === 'object' && !Array.isArray(diagnosticRaw)) {
    const diagnosticObj = diagnosticRaw as Record<string, unknown>
    return {
      entries,
      diagnostic: {
        count: Number.isFinite(Number(diagnosticObj.count)) ? Number(diagnosticObj.count) : entries.length,
        strategy: typeof diagnosticObj.strategy === 'string' ? diagnosticObj.strategy : 'missing-strategy',
        sessionId: Number.isFinite(Number(diagnosticObj.sessionId)) ? Number(diagnosticObj.sessionId) : undefined,
        languageMode: typeof diagnosticObj.languageMode === 'string' ? diagnosticObj.languageMode : undefined,
        openInputDesktopError: Number.isFinite(Number(diagnosticObj.openInputDesktopError))
          ? Number(diagnosticObj.openInputDesktopError)
          : undefined
      }
    }
  }

  return {
    entries,
    diagnostic: {
      count: entries.length,
      strategy: `snapshot-no-diagnostic:${Object.keys(obj).sort().join(',')}`
    }
  }
}

function defaultSelectedRuntimeIds(
  inventory: WindowInventoryEntry[],
  scope: LayoutManagedWindowScope
): Set<string> {
  if (scope === 'managed') {
    return new Set(inventory.map((entry) => entry.runtimeId))
  }

  const managed = inventory.filter((entry) => entry.source === 'managed').map((entry) => entry.runtimeId)
  if (managed.length > 0) {
    return new Set(managed)
  }

  return new Set(inventory.map((entry) => entry.runtimeId))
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

  const [layoutOpen, setLayoutOpen] = useState(false)
  const [layoutWorkspace, setLayoutWorkspace] = useState<{ id: string; name: string } | null>(null)
  const [layoutPresets, setLayoutPresets] = useState<LayoutPresetSummary[]>([])
  const [layoutInventory, setLayoutInventory] = useState<WindowInventoryEntry[]>([])
  const [layoutRawDebug, setLayoutRawDebug] = useState<RawWindowDebugEntry[]>([])
  const [layoutRawDebugDiagnostic, setLayoutRawDebugDiagnostic] = useState<RawWindowDebugDiagnostic | null>(null)
  const [layoutBackendInfo, setLayoutBackendInfo] = useState<BackendDebugInfo | null>(null)
  const [layoutShowRawDebug, setLayoutShowRawDebug] = useState(false)
  const [layoutPresetName, setLayoutPresetName] = useState('')
  const [layoutSelectedPresetId, setLayoutSelectedPresetId] = useState<string | null>(null)
  const [layoutSelectedRuntimeIds, setLayoutSelectedRuntimeIds] = useState<Set<string>>(new Set())
  const [layoutLoadResult, setLayoutLoadResult] = useState<LayoutLoadResult | null>(null)
  const [layoutCloseAllResult, setLayoutCloseAllResult] = useState<LayoutCloseAllResult | null>(null)
  const [layoutInventoryScope, setLayoutInventoryScope] = useState<LayoutManagedWindowScope>('managed')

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

  const refreshLayoutManagerData = useCallback(async (
    workspaceId: string,
    options?: { preferredPresetId?: string | null; scope?: LayoutManagedWindowScope }
  ) => {
    const scope = options?.scope ?? 'managed'
    const [presetResult, inventoryResult, rawDebugResult] = await Promise.all([
      unwrap(await getApi().layout.listPresets(workspaceId)),
      unwrap(await getApi().layout.inventory(workspaceId, scope)),
      unwrap(await getApi().layout.debugRawWindows(workspaceId))
    ])

    const presets = Array.isArray(presetResult) ? presetResult : []
    const inventory = Array.isArray(inventoryResult) ? inventoryResult : []
    const snapshot = normalizeRawDebugSnapshot(rawDebugResult)
    const rawDebug = snapshot.entries

    setLayoutPresets(presets)
    setLayoutInventory(inventory)
    setLayoutRawDebug(rawDebug)
    setLayoutRawDebugDiagnostic(snapshot.diagnostic)

    try {
      const backendInfo = unwrap(await getApi().debug.backendInfo())
      setLayoutBackendInfo(backendInfo)
    } catch {
      setLayoutBackendInfo(null)
    }

    const preferredPresetId = options?.preferredPresetId
    const selectedPresetId = preferredPresetId && presets.some((preset) => preset.id === preferredPresetId)
      ? preferredPresetId
      : (presets[0]?.id ?? null)
    setLayoutSelectedPresetId(selectedPresetId)
    setLayoutPresetName(selectedPresetId ? (presets.find((preset) => preset.id === selectedPresetId)?.name ?? '') : '')
    return { presets, inventory, rawDebug, selectedPresetId, scope }
  }, [])

  const openLayoutManager = (workspaceId: string) => {
    const workspace = workspaces.find((item) => item.id === workspaceId)
    if (!workspace) {
      setLastError('Workspace not found.')
      return
    }

    void runAction(async () => {
      const data = await refreshLayoutManagerData(workspaceId, { scope: 'managed' })
      setLayoutWorkspace({ id: workspace.id, name: workspace.name })
      setLayoutInventoryScope(data.scope)
      setLayoutSelectedRuntimeIds(defaultSelectedRuntimeIds(data.inventory, data.scope))
      setLayoutLoadResult(null)
      setLayoutCloseAllResult(null)
      setLayoutShowRawDebug(false)
      setLayoutOpen(true)
    }, { busyMessage: 'LOADING LAYOUT MANAGER' })
  }

  const closeLayoutManager = () => {
    setLayoutOpen(false)
    setLayoutWorkspace(null)
    setLayoutPresets([])
    setLayoutInventory([])
    setLayoutRawDebug([])
    setLayoutRawDebugDiagnostic(null)
    setLayoutBackendInfo(null)
    setLayoutShowRawDebug(false)
    setLayoutPresetName('')
    setLayoutSelectedPresetId(null)
    setLayoutSelectedRuntimeIds(new Set())
    setLayoutLoadResult(null)
    setLayoutCloseAllResult(null)
    setLayoutInventoryScope('managed')
  }

  const refreshOpenLayoutManager = () => {
    if (!layoutWorkspace) {
      return
    }
    void runAction(async () => {
      const data = await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: layoutSelectedPresetId,
        scope: layoutInventoryScope
      })
      setLayoutSelectedRuntimeIds((current) => {
        const stillValid = new Set<string>()
        for (const runtimeId of current) {
          if (data.inventory.some((entry) => entry.runtimeId === runtimeId)) {
            stillValid.add(runtimeId)
          }
        }
        if (stillValid.size === 0) {
          return defaultSelectedRuntimeIds(data.inventory, data.scope)
        }
        return stillValid
      })
    })
  }

  const changeLayoutInventoryScope = (scope: LayoutManagedWindowScope) => {
    if (!layoutWorkspace || layoutInventoryScope === scope) {
      return
    }

    void runAction(async () => {
      const data = await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: layoutSelectedPresetId,
        scope
      })
      setLayoutInventoryScope(scope)
      setLayoutSelectedRuntimeIds(defaultSelectedRuntimeIds(data.inventory, scope))
      setLayoutLoadResult(null)
      setLayoutCloseAllResult(null)
    })
  }

  const toggleLayoutRuntimeSelection = (runtimeId: string) => {
    setLayoutSelectedRuntimeIds((current) => {
      const next = new Set(current)
      if (next.has(runtimeId)) {
        next.delete(runtimeId)
      } else {
        next.add(runtimeId)
      }
      return next
    })
  }

  const saveLayoutPreset = (mode: 'create' | 'update') => {
    if (!layoutWorkspace) {
      return
    }

    void runAction(async () => {
      if (!layoutPresetName.trim()) {
        throw new Error('Preset name is required.')
      }

      if (layoutSelectedRuntimeIds.size === 0) {
        throw new Error('Select at least one window for the preset.')
      }

      const saved = unwrap(await getApi().layout.savePreset(layoutWorkspace.id, {
        presetId: mode === 'update' ? (layoutSelectedPresetId ?? undefined) : undefined,
        name: layoutPresetName.trim(),
        selectedRuntimeIds: Array.from(layoutSelectedRuntimeIds)
      }))

      setLayoutCloseAllResult(null)
      setLayoutLoadResult(null)
      await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: saved.id,
        scope: layoutInventoryScope
      })
      await refreshWorkspaces()
    })
  }

  const deleteLayoutPreset = () => {
    if (!layoutWorkspace || !layoutSelectedPresetId) {
      return
    }

    void runAction(async () => {
      unwrap(await getApi().layout.deletePreset(layoutWorkspace.id, layoutSelectedPresetId))
      setLayoutLoadResult(null)
      setLayoutCloseAllResult(null)
      await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: null,
        scope: layoutInventoryScope
      })
      await refreshWorkspaces()
    })
  }

  const loadLayoutPreset = () => {
    if (!layoutWorkspace || !layoutSelectedPresetId) {
      return
    }

    void runAction(async () => {
      const result = unwrap(await getApi().layout.loadPreset(layoutWorkspace.id, layoutSelectedPresetId))
      setLayoutLoadResult(result)
      setLayoutCloseAllResult(null)
      await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: layoutSelectedPresetId,
        scope: layoutInventoryScope
      })
      await refreshWorkspaces()
    }, { busyMessage: 'APPLYING WINDOW LAYOUT' })
  }

  const closeAllManagedWindows = () => {
    if (!layoutWorkspace) {
      return
    }

    void runAction(async () => {
      const result = unwrap(await getApi().layout.closeAllManaged(layoutWorkspace.id))
      setLayoutCloseAllResult(result)
      setLayoutLoadResult(null)
      await refreshLayoutManagerData(layoutWorkspace.id, {
        preferredPresetId: layoutSelectedPresetId,
        scope: layoutInventoryScope
      })
      await refreshWorkspaces()
    }, { busyMessage: 'CLOSING MANAGED WINDOWS' })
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
            onManageLayout={openLayoutManager}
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

      {layoutOpen && layoutWorkspace && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-surface border border-border rounded p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-white text-sm font-mono font-bold">MANAGE_LAYOUT_PRESETS :: {layoutWorkspace.name}</h3>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={refreshOpenLayoutManager}>
                  Refresh
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setLayoutShowRawDebug((current) => !current)}
                >
                  {layoutShowRawDebug ? 'Hide Raw Debug' : 'Show Raw Debug'}
                </Button>
                <Button variant="secondary" size="sm" onClick={closeLayoutManager}>
                  Close
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-slate-400 uppercase tracking-wider">Preset</label>
                  <select
                    value={layoutSelectedPresetId ?? ''}
                    onChange={(event) => {
                      const nextId = event.target.value || null
                      setLayoutSelectedPresetId(nextId)
                      const preset = layoutPresets.find((item) => item.id === nextId)
                      setLayoutPresetName(preset?.name ?? '')
                      setLayoutLoadResult(null)
                    }}
                    className="w-full mt-1 bg-elevated border border-border rounded px-2 py-2 text-sm font-mono text-white focus:outline-none focus:border-primary/50"
                  >
                    <option value="">Select preset</option>
                    {layoutPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.slotCount})
                      </option>
                    ))}
                  </select>
                  <Input label="Preset Name" value={layoutPresetName} onChange={setLayoutPresetName} />
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => saveLayoutPreset('create')}>
                    Save New
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!layoutSelectedPresetId}
                    onClick={() => saveLayoutPreset('update')}
                  >
                    Update Selected
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={!layoutSelectedPresetId}
                    onClick={deleteLayoutPreset}
                  >
                    Delete
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!layoutSelectedPresetId}
                    onClick={loadLayoutPreset}
                  >
                    Load
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={closeAllManagedWindows}
                  >
                    Close All Managed
                  </Button>
                </div>
                {layoutLoadResult && (
                  <div className="border border-border rounded p-3 space-y-1 bg-elevated/40">
                    <p className="text-xs font-mono text-slate-300">
                      Load Result: VSCode started {layoutLoadResult.startedCounts.vscode}, Shell started {layoutLoadResult.startedCounts.shell}
                    </p>
                    {layoutLoadResult.slotResults.map((result) => (
                      <p
                        key={result.slotId}
                        className={`text-xs font-mono ${result.status === 'failed' ? 'text-error' : result.status === 'spawned' ? 'text-warning' : 'text-primary'}`}
                      >
                        {result.slotId} [{result.kind}] :: {result.status}{result.reason ? ` (${result.reason})` : ''}
                      </p>
                    ))}
                  </div>
                )}
                {layoutCloseAllResult && (
                  <div className="border border-border rounded p-3 space-y-1 bg-elevated/40">
                    <p className="text-xs font-mono text-slate-300">
                      Close Managed Result: {layoutCloseAllResult.results.length} window(s)
                    </p>
                    {layoutCloseAllResult.results.map((result) => (
                      <p
                        key={`close-${result.runtimeId}`}
                        className={`text-xs font-mono ${result.status === 'failed' ? 'text-error' : result.status === 'not_found' ? 'text-warning' : 'text-primary'}`}
                      >
                        {result.runtimeId} :: {result.status}{result.reason ? ` (${result.reason})` : ''}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                    Inventory Scope
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      variant={layoutInventoryScope === 'managed' ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => changeLayoutInventoryScope('managed')}
                    >
                      Managed only
                    </Button>
                    <Button
                      variant={layoutInventoryScope === 'all' ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => changeLayoutInventoryScope('all')}
                    >
                      All discovered
                    </Button>
                  </div>
                </div>
                <p className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                  Window Inventory ({layoutInventory.length}) [{layoutInventoryScope}]
                </p>
                <p className="text-xs font-mono text-slate-500">
                  Raw windows snapshot: {layoutRawDebug.length}
                </p>
                {layoutRawDebugDiagnostic && (
                  <p className="text-xs font-mono text-slate-500">
                    strategy={layoutRawDebugDiagnostic.strategy} session={layoutRawDebugDiagnostic.sessionId ?? -1} lang={layoutRawDebugDiagnostic.languageMode ?? 'n/a'} openInputDesktopError={layoutRawDebugDiagnostic.openInputDesktopError ?? 0}
                  </p>
                )}
                {layoutBackendInfo && (
                  <p className="text-xs font-mono text-slate-500 break-all">
                    backend pid={layoutBackendInfo.pid} version={layoutBackendInfo.version} userData={layoutBackendInfo.userDataPath}
                  </p>
                )}
                <div className="max-h-[360px] overflow-auto border border-border rounded">
                  {layoutInventory.length === 0 && (
                    <p className="text-xs font-mono text-slate-500 p-3">No workspace windows detected.</p>
                  )}
                  {layoutInventory.map((entry) => (
                    <label
                      key={entry.runtimeId}
                      className="flex items-start gap-2 px-3 py-2 border-b border-border/50 last:border-b-0 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={layoutSelectedRuntimeIds.has(entry.runtimeId)}
                        onChange={() => toggleLayoutRuntimeSelection(entry.runtimeId)}
                        className="mt-0.5"
                      />
                      <span className="flex-1">
                        <span className="text-slate-100">{entry.kind}</span>
                        {' '}
                        <span className={entry.source === 'managed' ? 'text-primary' : 'text-slate-500'}>
                          [{entry.source ?? 'discovered'}]
                        </span>
                        {' :: '}
                        {entry.title ?? entry.runtimeId}
                        <br />
                        <span className="text-slate-400">
                          {entry.bounds.left},{entry.bounds.top} {entry.bounds.width}x{entry.bounds.height}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {layoutShowRawDebug && (
                  <div className="max-h-[240px] overflow-auto border border-border rounded">
                    {layoutRawDebug.length === 0 && (
                      <p className="text-xs font-mono text-slate-500 p-3">No raw windows from EnumWindows.</p>
                    )}
                    {layoutRawDebug.map((entry) => (
                      <div
                        key={`raw-${entry.pid}-${entry.hwnd}`}
                        className="px-3 py-2 border-b border-border/50 last:border-b-0 text-xs font-mono text-slate-200"
                      >
                        <span className="text-slate-100">{entry.processName || '<unknown process>'}</span>
                        {' :: '}
                        {entry.title || '<no title>'}
                        <br />
                        <span className="text-slate-400">
                          pid={entry.pid} hwnd={entry.hwnd} vis={entry.isVisible ? '1' : '0'} titleLen={entry.titleLength} bounds={entry.hasBounds ? '1' : '0'} kind={entry.matchedKind ?? 'none'} reason={entry.matchReason}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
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
