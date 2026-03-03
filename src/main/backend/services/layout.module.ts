import type {
  IpcResult,
  LayoutCloseAllResult,
  LayoutLoadResult,
  LayoutManagedWindowScope,
  LayoutPreset,
  LayoutPresetSummary,
  RawWindowDebugSnapshot,
  LayoutSlot,
  SaveLayoutPresetInput,
  WindowBounds,
  WindowInventoryEntry,
  WindowKind
} from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import type { WindowManager } from '../adapters/window-manager'
import type { WorkspaceRepository } from '../repositories/workspace.repository'
import type { WorkspaceModule } from './workspace.module'
import type { LayoutPresetRecord, WorkspaceRecord } from '../repositories/types'
import type { LoggingModule } from './logging.module'

const RETRY_DELAY_MS = 1000
const INVENTORY_TIMEOUT_MS = 20000

interface LegacyWindowSetup {
  type: WindowKind
  bounds: WindowBounds
}

export class LayoutModule {
  constructor(
    private readonly workspaceRepository: WorkspaceRepository,
    private readonly windowManager: WindowManager,
    private readonly workspaceModule: WorkspaceModule,
    private readonly loggingModule?: LoggingModule
  ) { }

  async inventory(workspaceId: string, scope: LayoutManagedWindowScope = 'managed'): Promise<IpcResult<WindowInventoryEntry[]>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      const discovered = await this.windowManager.getInventory(workspace.name, workspace.containerName)
      const managedRuntimeIds = this.reconcileManagedWindows(workspace.id, discovered)
      const inventory = scope === 'managed'
        ? discovered
          .filter((entry) => managedRuntimeIds.has(entry.runtimeId))
          .map((entry) => ({ ...entry, source: 'managed' as const }))
        : discovered.map((entry) => ({
          ...entry,
          source: managedRuntimeIds.has(entry.runtimeId) ? ('managed' as const) : ('discovered' as const)
        }))
      this.logWorkspace(workspace.id, 'info', 'layout.inventory', 'Layout inventory collected.', {
        count: inventory.length,
        scope,
        managedCount: inventory.filter((entry) => entry.source === 'managed').length
      })
      return inventory
    })
  }

  async debugRawWindows(workspaceId: string): Promise<IpcResult<RawWindowDebugSnapshot>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      const snapshot = await this.windowManager.getRawWindowDebug(workspace.name, workspace.containerName)
      this.logWorkspace(workspace.id, 'info', 'layout.inventory.debug', 'Layout raw window debug snapshot collected.', {
        count: snapshot.diagnostic.count,
        strategy: snapshot.diagnostic.strategy,
        sessionId: snapshot.diagnostic.sessionId,
        languageMode: snapshot.diagnostic.languageMode,
        openInputDesktopError: snapshot.diagnostic.openInputDesktopError
      })
      return snapshot
    })
  }

  async listPresets(workspaceId: string): Promise<IpcResult<LayoutPresetSummary[]>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      this.migrateLegacyLayoutIfNeeded(workspace)
      return this.workspaceRepository.listLayoutPresets(workspaceId).map((preset) => this.toPresetSummary(preset))
    })
  }

  async savePreset(workspaceId: string, input: SaveLayoutPresetInput): Promise<IpcResult<LayoutPreset>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      this.migrateLegacyLayoutIfNeeded(workspace)

      const presetName = input.name.trim()
      if (!presetName) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: 'Preset name is required.'
        })
      }

      const inventory = await this.windowManager.getInventory(workspace.name, workspace.containerName)
      const runtimeIdSet = new Set(input.selectedRuntimeIds)
      const selected = inventory.filter((entry) => runtimeIdSet.has(entry.runtimeId))

      if (selected.length === 0) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: 'Select at least one window before saving a preset.'
        })
      }

      const slots = this.createSlotsFromInventory(selected)
      const saved = this.workspaceRepository.upsertLayoutPreset(workspaceId, {
        presetId: input.presetId,
        name: presetName,
        slotsJson: JSON.stringify(slots)
      })
      this.logWorkspace(workspace.id, 'info', 'layout.preset.save', 'Layout preset saved.', {
        presetId: saved.id,
        slotCount: slots.length,
        mode: input.presetId ? 'update' : 'create'
      })

      return this.toPreset(saved)
    })
  }

  async deletePreset(workspaceId: string, presetId: string): Promise<IpcResult<{ presetId: string }>> {
    return this.execute(async () => {
      this.requireWorkspace(workspaceId)
      const deleted = this.workspaceRepository.deleteLayoutPreset(workspaceId, presetId)
      if (!deleted) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Layout preset ${presetId} not found.`
        })
      }
      this.logWorkspace(workspaceId, 'info', 'layout.preset.delete', 'Layout preset deleted.', {
        presetId
      })

      return { presetId }
    })
  }

  async loadPreset(workspaceId: string, presetId: string): Promise<IpcResult<LayoutLoadResult>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      this.migrateLegacyLayoutIfNeeded(workspace)
      const preset = this.workspaceRepository.getLayoutPreset(workspaceId, presetId)

      if (!preset) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Layout preset ${presetId} not found.`
        })
      }

      const parsedPreset = this.toPreset(preset)
      if (parsedPreset.slots.length === 0) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: 'Selected preset has no slots.'
        })
      }

      if (workspace.status !== 'running') {
        await this.workspaceModule.start(workspaceId)
      }

      const firstInventory = await this.getManagedInventory(workspace)
      const firstMapping = this.mapSlots(parsedPreset.slots, firstInventory)
      const missing = this.findMissingSlots(parsedPreset.slots, firstMapping)

      const startedCounts = {
        vscode: 0,
        shell: 0
      }

      for (const slot of missing) {
        if (slot.kind === 'vscode') {
          await this.workspaceModule.connect(workspaceId, { trackingMode: 'sync' })
          startedCounts.vscode += 1
        } else {
          await this.workspaceModule.connectShell(workspaceId, { trackingMode: 'sync' })
          startedCounts.shell += 1
        }
      }

      const minKindCounts = this.requiredKindCounts(parsedPreset.slots)
      const finalInventory = startedCounts.vscode > 0 || startedCounts.shell > 0
        ? await this.waitForManagedInventory(workspace, minKindCounts)
        : firstInventory

      const finalMapping = this.mapSlots(parsedPreset.slots, finalInventory)

      const assignments = parsedPreset.slots
        .map((slot) => ({ slot, entry: finalMapping.get(slot.slotId) }))
        .filter((item): item is { slot: LayoutSlot; entry: WindowInventoryEntry } => Boolean(item.entry?.hwnd))
        .map((item) => ({ hwnd: item.entry.hwnd as string, bounds: item.slot.bounds }))

      await this.windowManager.applyBounds(assignments)

      const slotResults = parsedPreset.slots.map((slot) => {
        const final = finalMapping.get(slot.slotId)
        const initial = firstMapping.get(slot.slotId)

        if (!final) {
          return {
            slotId: slot.slotId,
            kind: slot.kind,
            status: 'failed' as const,
            reason: 'window_not_found'
          }
        }

        const status = initial ? 'mapped' as const : 'spawned' as const
        return {
          slotId: slot.slotId,
          kind: slot.kind,
          status,
          runtimeId: final.runtimeId
        }
      })

      const result = {
        presetId: parsedPreset.id,
        slotResults,
        startedCounts
      }
      this.logWorkspace(workspace.id, 'info', 'layout.preset.load', 'Layout preset loaded.', {
        presetId: parsedPreset.id,
        slotCount: parsedPreset.slots.length,
        startedCounts,
        failedSlots: slotResults.filter((item) => item.status === 'failed').length
      })
      return result
    })
  }

  async closeAllManagedWindows(workspaceId: string): Promise<IpcResult<LayoutCloseAllResult>> {
    return this.execute(async () => {
      const workspace = this.requireWorkspace(workspaceId)
      const tracked = this.workspaceRepository.listManagedWindows(workspaceId, ['active', 'stale'])
      if (tracked.length === 0) {
        return {
          workspaceId,
          results: []
        }
      }

      const discovered = await this.windowManager.getInventory(workspace.name, workspace.containerName)
      const discoveredByRuntimeId = new Map(discovered.map((entry) => [entry.runtimeId, entry] as const))
      const closeTargets = tracked.map((trackedWindow) => {
        const live = discoveredByRuntimeId.get(trackedWindow.runtimeId)
        return {
          runtimeId: trackedWindow.runtimeId,
          hwnd: live?.hwnd ?? trackedWindow.hwnd ?? undefined,
          pid: live?.pid ?? trackedWindow.pid ?? undefined
        }
      })

      const results = await this.windowManager.closeWindows(closeTargets)
      const toClosed = results
        .filter((result) => result.status === 'closed' || result.status === 'not_found')
        .map((result) => result.runtimeId)
      this.workspaceRepository.setManagedWindowsState(workspaceId, toClosed, 'closed')

      this.logWorkspace(workspace.id, 'info', 'layout.managed.closeAll', 'Close all managed windows executed.', {
        trackedCount: tracked.length,
        closedCount: results.filter((result) => result.status === 'closed').length,
        notFoundCount: results.filter((result) => result.status === 'not_found').length,
        failedCount: results.filter((result) => result.status === 'failed').length
      })

      return {
        workspaceId,
        results
      }
    })
  }

  private async waitForInventory(
    workspace: WorkspaceRecord,
    minCounts: Record<WindowKind, number>
  ): Promise<WindowInventoryEntry[]> {
    const start = Date.now()
    let latest: WindowInventoryEntry[] = []

    while ((Date.now() - start) < INVENTORY_TIMEOUT_MS) {
      latest = await this.windowManager.getInventory(workspace.name, workspace.containerName)
      const counts = this.inventoryKindCounts(latest)
      if (counts.vscode >= minCounts.vscode && counts.shell >= minCounts.shell) {
        return latest
      }

      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }

    return latest
  }

  private async waitForManagedInventory(
    workspace: WorkspaceRecord,
    minCounts: Record<WindowKind, number>
  ): Promise<WindowInventoryEntry[]> {
    const start = Date.now()
    let latest: WindowInventoryEntry[] = []

    while ((Date.now() - start) < INVENTORY_TIMEOUT_MS) {
      latest = await this.getManagedInventory(workspace)
      const counts = this.inventoryKindCounts(latest)
      if (counts.vscode >= minCounts.vscode && counts.shell >= minCounts.shell) {
        return latest
      }

      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }

    return latest
  }

  private createSlotsFromInventory(entries: WindowInventoryEntry[]): LayoutSlot[] {
    const grouped: Record<WindowKind, WindowInventoryEntry[]> = {
      vscode: [],
      shell: []
    }

    for (const entry of entries) {
      grouped[entry.kind].push(entry)
    }

    const slots: LayoutSlot[] = []
    for (const kind of ['vscode', 'shell'] as const) {
      const ordered = grouped[kind].sort((a, b) => a.runtimeId.localeCompare(b.runtimeId))
      ordered.forEach((entry, index) => {
        slots.push({
          slotId: `${kind}-${index + 1}`,
          kind,
          bounds: entry.bounds,
          captureMeta: {
            titleSnapshot: entry.title,
            capturedAt: new Date().toISOString()
          }
        })
      })
    }

    return slots
  }

  private mapSlots(slots: LayoutSlot[], inventory: WindowInventoryEntry[]): Map<string, WindowInventoryEntry> {
    const mapping = new Map<string, WindowInventoryEntry>()

    for (const kind of ['vscode', 'shell'] as const) {
      const slotsByKind = slots.filter((slot) => slot.kind === kind).sort((a, b) => a.slotId.localeCompare(b.slotId))
      const windowsByKind = inventory.filter((window) => window.kind === kind)

      const unused = new Set(windowsByKind.map((window) => window.runtimeId))
      for (const slot of slotsByKind) {
        let best: WindowInventoryEntry | null = null
        let bestScore = Number.POSITIVE_INFINITY

        for (const window of windowsByKind) {
          if (!unused.has(window.runtimeId)) {
            continue
          }

          const score = this.boundsDistance(slot.bounds, window.bounds)
          if (score < bestScore || (score === bestScore && window.runtimeId < (best?.runtimeId ?? 'zzzz'))) {
            bestScore = score
            best = window
          }
        }

        if (best) {
          mapping.set(slot.slotId, best)
          unused.delete(best.runtimeId)
        }
      }
    }

    return mapping
  }

  private boundsDistance(a: WindowBounds, b: WindowBounds): number {
    const ax = a.left + (a.width / 2)
    const ay = a.top + (a.height / 2)
    const bx = b.left + (b.width / 2)
    const by = b.top + (b.height / 2)
    return Math.abs(ax - bx) + Math.abs(ay - by)
  }

  private requiredKindCounts(slots: LayoutSlot[]): Record<WindowKind, number> {
    return {
      vscode: slots.filter((slot) => slot.kind === 'vscode').length,
      shell: slots.filter((slot) => slot.kind === 'shell').length
    }
  }

  private inventoryKindCounts(inventory: WindowInventoryEntry[]): Record<WindowKind, number> {
    return {
      vscode: inventory.filter((entry) => entry.kind === 'vscode').length,
      shell: inventory.filter((entry) => entry.kind === 'shell').length
    }
  }

  private findMissingSlots(slots: LayoutSlot[], mapping: Map<string, WindowInventoryEntry>): LayoutSlot[] {
    return slots.filter((slot) => !mapping.has(slot.slotId))
  }

  private reconcileManagedWindows(workspaceId: string, discovered: WindowInventoryEntry[]): Set<string> {
    const managed = this.workspaceRepository.listManagedWindows(workspaceId, ['active', 'stale'])
    const managedRuntimeIds = new Set(managed.map((entry) => entry.runtimeId))
    const visibleManagedRuntimeIds = discovered
      .filter((entry) => managedRuntimeIds.has(entry.runtimeId))
      .map((entry) => entry.runtimeId)

    this.workspaceRepository.touchManagedWindows(workspaceId, visibleManagedRuntimeIds)
    this.workspaceRepository.markMissingManagedWindowsStale(workspaceId, visibleManagedRuntimeIds)

    return managedRuntimeIds
  }

  private async getManagedInventory(workspace: WorkspaceRecord): Promise<WindowInventoryEntry[]> {
    const discovered = await this.windowManager.getInventory(workspace.name, workspace.containerName)
    const managedRuntimeIds = this.reconcileManagedWindows(workspace.id, discovered)
    return discovered
      .filter((entry) => managedRuntimeIds.has(entry.runtimeId))
      .map((entry) => ({ ...entry, source: 'managed' as const }))
  }

  private requireWorkspace(workspaceId: string): WorkspaceRecord {
    const workspace = this.workspaceRepository.getById(workspaceId)
    if (!workspace) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Workspace ${workspaceId} not found.`
      })
    }

    return workspace
  }

  private toPresetSummary(record: LayoutPresetRecord): LayoutPresetSummary {
    return {
      id: record.id,
      name: record.name,
      slotCount: this.parseSlots(record.slotsJson).length,
      updatedAt: record.updatedAt
    }
  }

  private toPreset(record: LayoutPresetRecord): LayoutPreset {
    return {
      id: record.id,
      name: record.name,
      slots: this.parseSlots(record.slotsJson),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    }
  }

  private parseSlots(slotsJson: string): LayoutSlot[] {
    try {
      const raw = JSON.parse(slotsJson)
      if (!Array.isArray(raw)) {
        return []
      }

      const slots: LayoutSlot[] = []
      for (const value of raw) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          continue
        }

        const entry = value as Record<string, unknown>
        const kind = entry.kind === 'vscode' || entry.kind === 'shell' ? entry.kind : null
        const slotId = typeof entry.slotId === 'string' ? entry.slotId : null
        const boundsValue = entry.bounds
        if (!kind || !slotId || !boundsValue || typeof boundsValue !== 'object' || Array.isArray(boundsValue)) {
          continue
        }

        const bounds = boundsValue as Record<string, unknown>
        const left = Number(bounds.left)
        const top = Number(bounds.top)
        const width = Number(bounds.width)
        const height = Number(bounds.height)
        if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height)) {
          continue
        }

        const slot: LayoutSlot = {
          slotId,
          kind,
          bounds: { left, top, width, height }
        }
        if (entry.captureMeta && typeof entry.captureMeta === 'object' && !Array.isArray(entry.captureMeta)) {
          slot.captureMeta = entry.captureMeta as LayoutSlot['captureMeta']
        }
        slots.push(slot)
      }

      return slots
    } catch {
      return []
    }
  }

  private migrateLegacyLayoutIfNeeded(workspace: WorkspaceRecord): void {
    const existingPresets = this.workspaceRepository.listLayoutPresets(workspace.id)
    if (existingPresets.length > 0 || !workspace.layoutPresetLegacy) {
      return
    }

    let legacy: LegacyWindowSetup[] = []
    try {
      const raw = JSON.parse(workspace.layoutPresetLegacy)
      const list = Array.isArray(raw) ? raw : [raw]
      legacy = list
        .map((entry) => entry as Record<string, unknown>)
        .map((entry) => {
          const type = entry.type === 'vscode' || entry.type === 'shell' ? entry.type : null
          const boundsValue = entry.bounds
          if (!type || !boundsValue || typeof boundsValue !== 'object') {
            return null
          }

          const bounds = boundsValue as Record<string, unknown>
          const left = Number(bounds.left)
          const top = Number(bounds.top)
          const width = Number(bounds.width)
          const height = Number(bounds.height)
          if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height)) {
            return null
          }

          return {
            type,
            bounds: { left, top, width, height }
          } satisfies LegacyWindowSetup
        })
        .filter((entry): entry is LegacyWindowSetup => entry !== null)
    } catch {
      legacy = []
    }

    if (legacy.length === 0) {
      this.workspaceRepository.clearLegacyLayout(workspace.id)
      return
    }

    const slots: LayoutSlot[] = legacy.map((item, index) => ({
      slotId: `${item.type}-${index + 1}`,
      kind: item.type,
      bounds: item.bounds,
      captureMeta: {
        titleSnapshot: 'legacy-layout-migration',
        capturedAt: new Date().toISOString()
      }
    }))

    this.workspaceRepository.upsertLayoutPreset(workspace.id, {
      name: 'Migrated Layout',
      slotsJson: JSON.stringify(slots)
    })
    this.workspaceRepository.clearLegacyLayout(workspace.id)
  }

  private async execute<T>(action: () => Promise<T>): Promise<IpcResult<T>> {
    try {
      const data = await action()
      return { ok: true, data }
    } catch (error) {
      if (error instanceof AppError) {
        this.loggingModule?.logApp('warn', 'layout.error', error.userMessage, {
          technicalDetail: error.technicalDetail
        })
        return { ok: false, error: error.toPayload() }
      }

      const detail = error instanceof Error ? error.message : String(error)
      this.loggingModule?.logApp('error', 'layout.error', 'Unexpected layout module error.', {
        technicalDetail: detail
      })
      return {
        ok: false,
        error: {
          category: 'RuntimeError',
          userMessage: 'An unexpected layout error occurred.',
          technicalDetail: detail
        }
      }
    }
  }

  private logWorkspace(
    workspaceId: string,
    level: 'info' | 'warn' | 'error',
    category: string,
    message: string,
    context?: Record<string, unknown>
  ): void {
    this.loggingModule?.logWorkspace(workspaceId, level, category, message, context)
  }
}
