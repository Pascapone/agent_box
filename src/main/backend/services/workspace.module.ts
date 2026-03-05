import { randomUUID } from 'node:crypto'
import type {
  WindowKind,
  WorkspacePortAvailability,
  WorkspacePortAvailabilityInput,
  WorkspacePortMapping,
  Workspace,
  WorkspaceCreateInput,
  WorkspaceDeleteInput
} from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import type { WorkspaceRepository } from '../repositories/workspace.repository'
import type { RuntimeAdapterDockerCli } from '../runtime/docker-runtime'
import type { LoggingModule } from './logging.module'
import type { VSCodeConnector } from '../adapters/vscode-connector'
import type { ShellConnector } from '../adapters/shell-connector'
import type { SettingsRepository } from '../repositories/settings.repository'
import type { PortPolicyService } from './port-policy.service'
import type { WindowManager } from '../adapters/window-manager'

const NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-_]{1,62}$/
const PORT_RANGE_MIN = 1
const PORT_RANGE_MAX = 65535
const DEFAULT_WORKSPACE_ENV: Record<string, string> = {
  HOST: '0.0.0.0',
  HOSTNAME: '0.0.0.0'
}
const GITHUB_WORKSPACE_ENV_KEYS = [
  'AIB_GITHUB_APP_INSTALL_URL',
  'AIB_GITHUB_APP_SLUG',
  'AIB_GITHUB_OAUTH_CLIENT_ID',
  'AIB_GITHUB_OAUTH_SCOPE'
] as const
const CONNECT_TRACK_TIMEOUT_SYNC_MS = 20000
const CONNECT_TRACK_TIMEOUT_ASYNC_MS = 6000
const CONNECT_TRACK_POLL_MS = 700

export class WorkspaceModule {
  constructor(
    private readonly workspaceRepository: WorkspaceRepository,
    private readonly runtime: RuntimeAdapterDockerCli,
    private readonly logging: LoggingModule,
    private readonly vscodeConnector: VSCodeConnector,
    private readonly shellConnector: ShellConnector,
    private readonly settingsRepository: SettingsRepository,
    private readonly portPolicyService: PortPolicyService,
    private readonly windowManager: WindowManager,
    private readonly githubInstallResolver?: () => Promise<{ installUrl: string; appSlug?: string }>
  ) { }

  async list(): Promise<Workspace[]> {
    const records = this.workspaceRepository.list()
    const presetsByWorkspaceId = this.workspaceRepository.listLayoutPresetsByWorkspaceIds(records.map((record) => record.id))
    return records.map((record) => ({
      id: record.id,
      name: record.name,
      description: record.description ?? undefined,
      baseImage: record.baseImage,
      status: record.status,
      uptime: this.toUptime(record.lastStartedAt, record.status),
      mcpTools: record.mcpTools,
      ports: record.ports.map((port) => ({
        hostPort: port.hostPort,
        containerPort: port.containerPort,
        protocol: port.protocol
      })),
      layoutPresets: (presetsByWorkspaceId.get(record.id) ?? []).map((preset) => ({
        id: preset.id,
        name: preset.name,
        slotCount: this.safeSlotCount(preset.slotsJson),
        updatedAt: preset.updatedAt
      }))
    }))
  }

  async create(input: WorkspaceCreateInput): Promise<Workspace> {
    const name = input.name.trim()
    if (!NAME_PATTERN.test(name)) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Workspace name must be 2-63 chars and contain only alphanumeric, dash, underscore.'
      })
    }

    if (this.workspaceRepository.getByName(name)) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Workspace "${name}" already exists.`
      })
    }

    const requestedPorts = this.normalizePorts(input.ports ?? [])
    this.validatePorts(requestedPorts)

    const availability = await this.portPolicyService.getAvailability(requestedPorts)
    const unavailablePort = availability.find((entry) => !entry.available)
    if (unavailablePort) {
      const conflictHint = unavailablePort.conflictingWorkspaceId
        ? ` (workspace: ${unavailablePort.conflictingWorkspaceId})`
        : ''
      throw new AppError({
        category: 'PolicyError',
        userMessage: `Port ${unavailablePort.hostPort}/${unavailablePort.protocol} is not available: ${unavailablePort.reason}${conflictHint}.`
      })
    }

    await this.runtime.ensureLinuxImage(input.baseImage)

    const id = randomUUID()
    const containerName = `aib-${name.toLowerCase()}-${id.slice(0, 8)}`
    const volumeName = `aib-volume-${id}`

    const resolvedEnvironment = await this.mergeWorkspaceEnvironment(input.environment)
    await this.runtime.createWorkspaceRuntime({
      containerName,
      volumeName,
      baseImage: input.baseImage,
      ports: requestedPorts,
      environment: resolvedEnvironment
    })

    const record = this.workspaceRepository.create({
      id,
      name,
      description: input.description,
      baseImage: input.baseImage,
      status: 'stopped',
      containerName,
      volumeName,
      mcpTools: [],
      ports: requestedPorts
    })

    this.logging.logWorkspace(record.id, 'info', 'workspace.create', `Workspace ${record.name} created.`)

    await this.runtime.startContainer(record.containerName)
    await this.ensureGithubCliBestEffort(record.id, record.containerName)
    const started = this.workspaceRepository.updateStatus(record.id, 'running')
    this.logging.logWorkspace(record.id, 'info', 'workspace.start', `Workspace ${record.name} auto-started after create.`)

    return {
      id: started.id,
      name: started.name,
      description: started.description ?? undefined,
      baseImage: started.baseImage,
      status: started.status,
      uptime: this.toUptime(started.lastStartedAt, started.status),
      mcpTools: started.mcpTools,
      ports: started.ports.map((port) => ({
        hostPort: port.hostPort,
        containerPort: port.containerPort,
        protocol: port.protocol
      }))
    }
  }

  async portAvailability(input: WorkspacePortAvailabilityInput): Promise<WorkspacePortAvailability[]> {
    const ports = this.normalizePorts(input.ports ?? [])
    this.validatePorts(ports)
    return this.portPolicyService.getAvailability(ports, {
      excludeWorkspaceId: input.excludeWorkspaceId
    })
  }

  async start(id: string): Promise<Workspace> {
    const record = this.requireWorkspace(id)
    await this.runtime.startContainer(record.containerName)
    await this.ensureGithubCliBestEffort(record.id, record.containerName)
    const updated = this.workspaceRepository.updateStatus(id, 'running')
    this.logging.logWorkspace(id, 'info', 'workspace.start', `Workspace ${updated.name} started.`)

    return this.toWorkspace(updated)
  }

  async stop(id: string): Promise<Workspace> {
    const record = this.requireWorkspace(id)
    await this.runtime.stopContainer(record.containerName)
    const updated = this.workspaceRepository.updateStatus(id, 'stopped')
    this.logging.logWorkspace(id, 'info', 'workspace.stop', `Workspace ${updated.name} stopped.`)

    return this.toWorkspace(updated)
  }

  async delete(input: WorkspaceDeleteInput): Promise<{ id: string }> {
    const record = this.requireWorkspace(input.id)
    if (record.name !== input.confirmationName) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'Delete blocked: confirmation name does not match exactly.'
      })
    }

    const cleanup = await this.runtime.deleteWorkspaceRuntime(record.containerName, record.volumeName)
    this.workspaceRepository.remove(record.id)

    this.logging.logWorkspace(
      record.id,
      cleanup.containerDeleted && cleanup.volumeDeleted ? 'info' : 'warn',
      'workspace.delete',
      `Workspace ${record.name} deleted.`,
      cleanup
    )

    return { id: record.id }
  }

  async connect(
    id: string,
    options?: { trackingMode?: 'sync' | 'async' }
  ): Promise<{ id: string; connected: boolean }> {
    const record = this.requireWorkspace(id)
    const settings = this.settingsRepository.getSettings()
    const baseline = await this.captureInventoryBaseline(record.name, record.containerName, 'vscode')
    await this.vscodeConnector.connect(settings.vscodePath, {
      workspaceName: record.name,
      containerName: record.containerName
    })
    const trackingMode = options?.trackingMode ?? 'async'
    const trackPromise = this.trackManagedWindowsAfterLaunch(
      record.id,
      record.name,
      record.containerName,
      'vscode',
      'connect',
      baseline,
      {
        timeoutMs: trackingMode === 'sync' ? CONNECT_TRACK_TIMEOUT_SYNC_MS : CONNECT_TRACK_TIMEOUT_ASYNC_MS
      }
    )
    if (trackingMode === 'sync') {
      await trackPromise
    } else {
      void trackPromise.catch(() => undefined)
    }

    this.logging.logWorkspace(id, 'info', 'workspace.connect', `Workspace ${record.name} connected to VSCode.`)
    return { id, connected: true }
  }

  async connectShell(
    id: string,
    options?: { trackingMode?: 'sync' | 'async' }
  ): Promise<{ id: string; connected: boolean }> {
    const record = this.requireWorkspace(id)
    const baseline = await this.captureInventoryBaseline(record.name, record.containerName, 'shell')
    await this.shellConnector.connect({
      workspaceName: record.name,
      containerName: record.containerName
    })
    const trackingMode = options?.trackingMode ?? 'async'
    const trackPromise = this.trackManagedWindowsAfterLaunch(
      record.id,
      record.name,
      record.containerName,
      'shell',
      'connectShell',
      baseline,
      {
        timeoutMs: trackingMode === 'sync' ? CONNECT_TRACK_TIMEOUT_SYNC_MS : CONNECT_TRACK_TIMEOUT_ASYNC_MS
      }
    )
    if (trackingMode === 'sync') {
      await trackPromise
    } else {
      void trackPromise.catch(() => undefined)
    }

    this.logging.logWorkspace(id, 'info', 'workspace.connectShell', `Workspace ${record.name} shell opened.`)
    return { id, connected: true }
  }

  private requireWorkspace(id: string) {
    const record = this.workspaceRepository.getById(id)
    if (!record) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Workspace ${id} not found.`
      })
    }

    return record
  }

  private toWorkspace(record: ReturnType<WorkspaceRepository['getById']> extends infer T ? Exclude<T, null> : never): Workspace {
    return {
      id: record.id,
      name: record.name,
      description: record.description ?? undefined,
      baseImage: record.baseImage,
      status: record.status,
      uptime: this.toUptime(record.lastStartedAt, record.status),
      mcpTools: record.mcpTools,
      ports: record.ports.map((port) => ({
        hostPort: port.hostPort,
        containerPort: port.containerPort,
        protocol: port.protocol
      })),
      layoutPresets: this.workspaceRepository.listLayoutPresets(record.id).map((preset) => ({
        id: preset.id,
        name: preset.name,
        slotCount: this.safeSlotCount(preset.slotsJson),
        updatedAt: preset.updatedAt
      }))
    }
  }

  private safeSlotCount(slotsJson: string): number {
    try {
      const parsed = JSON.parse(slotsJson)
      if (!Array.isArray(parsed)) {
        return 0
      }
      return parsed.length
    } catch {
      return 0
    }
  }

  private normalizePorts(ports: WorkspacePortMapping[]): WorkspacePortMapping[] {
    return ports.map((port) => ({
      hostPort: port.hostPort,
      containerPort: port.containerPort,
      protocol: port.protocol ?? 'tcp'
    }))
  }

  private async mergeWorkspaceEnvironment(input: Record<string, string> | undefined): Promise<Record<string, string>> {
    const merged: Record<string, string> = { ...input }
    for (const [key, value] of Object.entries(DEFAULT_WORKSPACE_ENV)) {
      if (!merged[key]) {
        merged[key] = value
      }
    }

    for (const key of GITHUB_WORKSPACE_ENV_KEYS) {
      const hostValue = process.env[key]
      if (hostValue && !merged[key]) {
        merged[key] = hostValue
      }
    }

    if (!merged.AIB_GITHUB_APP_INSTALL_URL) {
      if (merged.AIB_GITHUB_APP_SLUG) {
        merged.AIB_GITHUB_APP_INSTALL_URL = `https://github.com/apps/${merged.AIB_GITHUB_APP_SLUG}/installations/new`
      } else if (this.githubInstallResolver) {
        try {
          const resolved = await this.githubInstallResolver()
          if (resolved.installUrl && !merged.AIB_GITHUB_APP_INSTALL_URL) {
            merged.AIB_GITHUB_APP_INSTALL_URL = resolved.installUrl
          }
          if (resolved.appSlug && !merged.AIB_GITHUB_APP_SLUG) {
            merged.AIB_GITHUB_APP_SLUG = resolved.appSlug
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          this.logging.logApp('warn', 'workspace.env.githubInstallUrl', 'Could not auto-resolve GitHub install URL for workspace environment.', {
            technicalDetail: detail
          })
        }
      }
    }

    return merged
  }

  private validatePorts(ports: WorkspacePortMapping[]): void {
    const seen = new Set<string>()
    for (const port of ports) {
      if (!Number.isInteger(port.hostPort) || port.hostPort < PORT_RANGE_MIN || port.hostPort > PORT_RANGE_MAX) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Host port must be an integer between ${PORT_RANGE_MIN} and ${PORT_RANGE_MAX}.`
        })
      }

      if (!Number.isInteger(port.containerPort) || port.containerPort < PORT_RANGE_MIN || port.containerPort > PORT_RANGE_MAX) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Container port must be an integer between ${PORT_RANGE_MIN} and ${PORT_RANGE_MAX}.`
        })
      }

      if (port.protocol !== 'tcp' && port.protocol !== 'udp') {
        throw new AppError({
          category: 'ValidationError',
          userMessage: 'Protocol must be tcp or udp.'
        })
      }

      const key = `${port.hostPort}/${port.protocol}`
      if (seen.has(key)) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Duplicate host port mapping detected: ${key}.`
        })
      }
      seen.add(key)
    }
  }

  private toUptime(lastStartedAt: string | null, status: Workspace['status']): string | undefined {
    if (!lastStartedAt || status !== 'running') {
      return undefined
    }

    const diffMs = Date.now() - new Date(lastStartedAt).getTime()
    const minutes = Math.max(0, Math.floor(diffMs / 60000))
    const hours = Math.floor(minutes / 60)
    const restMinutes = minutes % 60
    return `${hours}h ${restMinutes}m`
  }

  private async captureInventoryBaseline(
    workspaceName: string,
    containerName: string,
    kind: WindowKind
  ): Promise<Set<string>> {
    try {
      const inventory = await this.windowManager.getInventory(workspaceName, containerName)
      return new Set(inventory.filter((entry) => entry.kind === kind).map((entry) => entry.runtimeId))
    } catch {
      return new Set()
    }
  }

  private async trackManagedWindowsAfterLaunch(
    workspaceId: string,
    workspaceName: string,
    containerName: string,
    kind: WindowKind,
    startedBy: 'connect' | 'connectShell',
    baseline: Set<string>,
    options?: { timeoutMs?: number; minSightings?: number }
  ): Promise<void> {
    const timeoutMs = options?.timeoutMs ?? CONNECT_TRACK_TIMEOUT_SYNC_MS
    const minSightings = options?.minSightings ?? 2
    const start = Date.now()
    const sightings = new Map<string, number>()
    let lastSeen = new Set<string>()
    while ((Date.now() - start) < timeoutMs) {
      try {
        const inventory = await this.windowManager.getInventory(workspaceName, containerName)
        const candidates = inventory.filter((entry) => entry.kind === kind && !baseline.has(entry.runtimeId))
        const currentSeen = new Set<string>()
        for (const candidate of candidates) {
          currentSeen.add(candidate.runtimeId)
          const nextSightings = lastSeen.has(candidate.runtimeId)
            ? (sightings.get(candidate.runtimeId) ?? 0) + 1
            : 1
          sightings.set(candidate.runtimeId, nextSightings)
        }

        for (const runtimeId of Array.from(sightings.keys())) {
          if (!currentSeen.has(runtimeId)) {
            sightings.delete(runtimeId)
          }
        }

        const stable = candidates.filter((entry) => (sightings.get(entry.runtimeId) ?? 0) >= minSightings)
        if (stable.length > 0) {
          for (const window of stable) {
            this.workspaceRepository.upsertManagedWindow({
              workspaceId,
              runtimeId: window.runtimeId,
              kind: window.kind,
              pid: window.pid,
              hwnd: window.hwnd,
              startedBy
            })
          }
          this.logging.logWorkspace(workspaceId, 'info', 'layout.managed.track', 'Managed window tracking updated.', {
            startedBy,
            kind,
            trackedCount: stable.length
          })
          return
        }
        lastSeen = currentSeen
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        this.logging.logWorkspace(workspaceId, 'warn', 'layout.managed.track', 'Managed window tracking attempt failed.', {
          startedBy,
          kind,
          technicalDetail: detail
        })
      }

      await new Promise((resolve) => setTimeout(resolve, CONNECT_TRACK_POLL_MS))
    }

    this.logging.logWorkspace(workspaceId, 'warn', 'layout.managed.track', 'No newly launched managed windows detected in timeout.', {
      startedBy,
      kind,
      timeoutMs
    })
  }

  private async ensureGithubCliBestEffort(workspaceId: string, containerName: string): Promise<void> {
    try {
      await this.runtime.ensureWorkspaceGithubCli(containerName)
    } catch (error) {
      const detail = error instanceof AppError
        ? (error.technicalDetail ?? error.userMessage)
        : (error instanceof Error ? error.message : String(error))
      this.logging.logWorkspace(
        workspaceId,
        'warn',
        'workspace.githubCli.provision',
        'GitHub CLI provisioning failed. Workspace continues without preinstalled GitHub CLI.',
        { technicalDetail: detail }
      )
    }
  }
}
