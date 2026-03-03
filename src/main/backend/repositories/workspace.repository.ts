import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { WindowKind, WorkspacePortMapping, WorkspacePortProtocol } from '../../../shared/contracts'
import type { LayoutPresetRecord, ManagedWindowRecord, WorkspacePortRecord, WorkspaceRecord } from './types'

interface WorkspaceInsert {
  id: string
  name: string
  description?: string
  baseImage: string
  status: WorkspaceRecord['status']
  containerName: string
  volumeName: string
  mcpTools?: string[]
  ports?: WorkspacePortMapping[]
  layoutPreset?: string
}

interface LayoutPresetUpsertInput {
  presetId?: string
  name: string
  slotsJson: string
}

interface ManagedWindowUpsertInput {
  workspaceId: string
  runtimeId: string
  kind: WindowKind
  pid?: number
  hwnd?: string
  startedBy: 'connect' | 'connectShell'
}

export class WorkspaceRepository {
  constructor(private readonly db: DatabaseSync) { }

  list(): WorkspaceRecord[] {
    const rows = this.db.prepare('SELECT * FROM workspaces ORDER BY created_at DESC').all() as Record<string, unknown>[]
    const workspaceIds = rows.map((row) => String(row.id))
    const portsByWorkspaceId = this.loadPortsByWorkspaceIds(workspaceIds)
    return rows.map((row) => this.map(row, portsByWorkspaceId.get(String(row.id)) ?? []))
  }

  getById(id: string): WorkspaceRecord | null {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!row) {
      return null
    }

    const ports = this.listPortsByWorkspaceId(id)
    return this.map(row, ports)
  }

  getByName(name: string): WorkspaceRecord | null {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE name = ?').get(name) as Record<string, unknown> | undefined
    if (!row) {
      return null
    }

    const ports = this.listPortsByWorkspaceId(String(row.id))
    return this.map(row, ports)
  }

  findConflictingWorkspaceId(hostPort: number, protocol: WorkspacePortProtocol, excludeWorkspaceId?: string): string | null {
    if (excludeWorkspaceId) {
      const row = this.db
        .prepare(
          `SELECT workspace_id FROM workspace_ports
          WHERE host_port = ? AND protocol = ? AND workspace_id != ?
          LIMIT 1`
        )
        .get(hostPort, protocol, excludeWorkspaceId) as { workspace_id: string } | undefined

      return row?.workspace_id ?? null
    }

    const row = this.db
      .prepare('SELECT workspace_id FROM workspace_ports WHERE host_port = ? AND protocol = ? LIMIT 1')
      .get(hostPort, protocol) as { workspace_id: string } | undefined

    return row?.workspace_id ?? null
  }

  create(input: WorkspaceInsert): WorkspaceRecord {
    const now = new Date().toISOString()
    const insertWorkspace = this.db.prepare(
      `INSERT INTO workspaces
      (id, name, description, base_image, status, container_name, volume_name, mcp_tools_json, layout_preset_json, created_at, updated_at, last_started_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
    )
    const insertPort = this.db.prepare(
      `INSERT INTO workspace_ports
      (id, workspace_id, host_port, container_port, protocol, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`
    )

    this.db.exec('BEGIN')
    try {
      insertWorkspace.run(
        input.id,
        input.name,
        input.description ?? null,
        input.baseImage,
        input.status,
        input.containerName,
        input.volumeName,
        JSON.stringify(input.mcpTools ?? []),
        input.layoutPreset ?? null,
        now,
        now
      )

      for (const port of input.ports ?? []) {
        insertPort.run(randomUUID(), input.id, port.hostPort, port.containerPort, port.protocol, now, now)
      }

      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }

    return this.getById(input.id) as WorkspaceRecord
  }

  updateStatus(id: string, status: WorkspaceRecord['status']): WorkspaceRecord {
    const now = new Date().toISOString()
    this.db
      .prepare("UPDATE workspaces SET status = ?, updated_at = ?, last_started_at = CASE WHEN ? = 'running' THEN ? ELSE last_started_at END WHERE id = ?")
      .run(status, now, status, now, id)

    return this.getById(id) as WorkspaceRecord
  }

  upsertLayoutPreset(workspaceId: string, input: LayoutPresetUpsertInput): LayoutPresetRecord {
    const now = new Date().toISOString()
    const trimmedName = input.name.trim()

    if (input.presetId) {
      this.db
        .prepare(
          `UPDATE layout_presets
           SET name = ?, slots_json = ?, updated_at = ?
           WHERE id = ? AND workspace_id = ?`
        )
        .run(trimmedName, input.slotsJson, now, input.presetId, workspaceId)

      const updated = this.getLayoutPreset(workspaceId, input.presetId)
      if (updated) {
        return updated
      }
    }

    const presetId = randomUUID()
    this.db
      .prepare(
        `INSERT INTO layout_presets (id, workspace_id, name, slots_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(presetId, workspaceId, trimmedName, input.slotsJson, now, now)

    return this.getLayoutPreset(workspaceId, presetId) as LayoutPresetRecord
  }

  listLayoutPresets(workspaceId: string): LayoutPresetRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, name, slots_json, created_at, updated_at
         FROM layout_presets
         WHERE workspace_id = ?
         ORDER BY updated_at DESC, name ASC`
      )
      .all(workspaceId) as Record<string, unknown>[]

    return rows.map((row) => this.mapLayoutPreset(row))
  }

  listLayoutPresetsByWorkspaceIds(workspaceIds: string[]): Map<string, LayoutPresetRecord[]> {
    if (workspaceIds.length === 0) {
      return new Map()
    }

    const placeholders = workspaceIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT id, workspace_id, name, slots_json, created_at, updated_at
         FROM layout_presets
         WHERE workspace_id IN (${placeholders})
         ORDER BY workspace_id, updated_at DESC, name ASC`
      )
      .all(...workspaceIds) as Record<string, unknown>[]

    const grouped = new Map<string, LayoutPresetRecord[]>()
    for (const row of rows) {
      const preset = this.mapLayoutPreset(row)
      const existing = grouped.get(preset.workspaceId) ?? []
      existing.push(preset)
      grouped.set(preset.workspaceId, existing)
    }

    return grouped
  }

  getLayoutPreset(workspaceId: string, presetId: string): LayoutPresetRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, workspace_id, name, slots_json, created_at, updated_at
         FROM layout_presets
         WHERE workspace_id = ? AND id = ?`
      )
      .get(workspaceId, presetId) as Record<string, unknown> | undefined

    if (!row) {
      return null
    }

    return this.mapLayoutPreset(row)
  }

  deleteLayoutPreset(workspaceId: string, presetId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM layout_presets WHERE workspace_id = ? AND id = ?')
      .run(workspaceId, presetId)

    return Number(result.changes ?? 0) > 0
  }

  clearLegacyLayout(workspaceId: string): void {
    this.db.prepare('UPDATE workspaces SET layout_preset_json = NULL WHERE id = ?').run(workspaceId)
  }

  upsertManagedWindow(input: ManagedWindowUpsertInput): ManagedWindowRecord {
    const now = new Date().toISOString()
    const existing = this.db
      .prepare(
        `SELECT id
         FROM workspace_managed_windows
         WHERE workspace_id = ? AND runtime_id = ?`
      )
      .get(input.workspaceId, input.runtimeId) as { id: string } | undefined

    if (existing) {
      this.db
        .prepare(
          `UPDATE workspace_managed_windows
           SET kind = ?, pid = ?, hwnd = ?, started_by = ?, last_seen_at = ?, state = 'active'
           WHERE id = ?`
        )
        .run(input.kind, input.pid ?? null, input.hwnd ?? null, input.startedBy, now, existing.id)

      return this.getManagedWindowById(existing.id) as ManagedWindowRecord
    }

    const id = randomUUID()
    this.db
      .prepare(
        `INSERT INTO workspace_managed_windows
         (id, workspace_id, runtime_id, kind, pid, hwnd, started_by, tracked_at, last_seen_at, state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
      )
      .run(
        id,
        input.workspaceId,
        input.runtimeId,
        input.kind,
        input.pid ?? null,
        input.hwnd ?? null,
        input.startedBy,
        now,
        now
      )

    return this.getManagedWindowById(id) as ManagedWindowRecord
  }

  listManagedWindows(
    workspaceId: string,
    states: Array<'active' | 'closed' | 'stale'> = ['active']
  ): ManagedWindowRecord[] {
    if (states.length === 0) {
      return []
    }

    const placeholders = states.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT * FROM workspace_managed_windows
         WHERE workspace_id = ? AND state IN (${placeholders})
         ORDER BY tracked_at DESC`
      )
      .all(workspaceId, ...states) as Record<string, unknown>[]

    return rows.map((row) => this.mapManagedWindow(row))
  }

  touchManagedWindows(workspaceId: string, runtimeIds: string[]): void {
    if (runtimeIds.length === 0) {
      return
    }

    const now = new Date().toISOString()
    const placeholders = runtimeIds.map(() => '?').join(',')
    this.db
      .prepare(
        `UPDATE workspace_managed_windows
         SET last_seen_at = ?, state = 'active'
         WHERE workspace_id = ? AND runtime_id IN (${placeholders})`
      )
      .run(now, workspaceId, ...runtimeIds)
  }

  setManagedWindowsState(
    workspaceId: string,
    runtimeIds: string[],
    state: 'active' | 'closed' | 'stale'
  ): void {
    if (runtimeIds.length === 0) {
      return
    }

    const now = new Date().toISOString()
    const placeholders = runtimeIds.map(() => '?').join(',')
    this.db
      .prepare(
        `UPDATE workspace_managed_windows
         SET state = ?, last_seen_at = ?
         WHERE workspace_id = ? AND runtime_id IN (${placeholders})`
      )
      .run(state, now, workspaceId, ...runtimeIds)
  }

  markMissingManagedWindowsStale(workspaceId: string, visibleRuntimeIds: string[]): void {
    const now = new Date().toISOString()
    if (visibleRuntimeIds.length === 0) {
      this.db
        .prepare(
          `UPDATE workspace_managed_windows
           SET state = 'stale', last_seen_at = ?
           WHERE workspace_id = ? AND state = 'active'`
        )
        .run(now, workspaceId)
      return
    }

    const placeholders = visibleRuntimeIds.map(() => '?').join(',')
    this.db
      .prepare(
        `UPDATE workspace_managed_windows
         SET state = 'stale', last_seen_at = ?
         WHERE workspace_id = ? AND state = 'active' AND runtime_id NOT IN (${placeholders})`
      )
      .run(now, workspaceId, ...visibleRuntimeIds)
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM workspaces WHERE id = ?').run(id)
  }

  private listPortsByWorkspaceId(workspaceId: string): WorkspacePortRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM workspace_ports WHERE workspace_id = ? ORDER BY host_port ASC')
      .all(workspaceId) as Record<string, unknown>[]

    return rows.map((row) => this.mapPort(row))
  }

  private loadPortsByWorkspaceIds(workspaceIds: string[]): Map<string, WorkspacePortRecord[]> {
    if (workspaceIds.length === 0) {
      return new Map()
    }

    const placeholders = workspaceIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT * FROM workspace_ports
         WHERE workspace_id IN (${placeholders})
         ORDER BY workspace_id, host_port ASC`
      )
      .all(...workspaceIds) as Record<string, unknown>[]

    const grouped = new Map<string, WorkspacePortRecord[]>()
    for (const row of rows) {
      const port = this.mapPort(row)
      const list = grouped.get(port.workspaceId) ?? []
      list.push(port)
      grouped.set(port.workspaceId, list)
    }

    return grouped
  }

  private mapPort(row: Record<string, unknown>): WorkspacePortRecord {
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      hostPort: Number(row.host_port),
      containerPort: Number(row.container_port),
      protocol: row.protocol as WorkspacePortProtocol
    }
  }

  private mapLayoutPreset(row: Record<string, unknown>): LayoutPresetRecord {
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      name: String(row.name),
      slotsJson: String(row.slots_json),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }

  private getManagedWindowById(id: string): ManagedWindowRecord | null {
    const row = this.db
      .prepare('SELECT * FROM workspace_managed_windows WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined

    if (!row) {
      return null
    }

    return this.mapManagedWindow(row)
  }

  private mapManagedWindow(row: Record<string, unknown>): ManagedWindowRecord {
    const stateRaw = String(row.state)
    const state: ManagedWindowRecord['state'] =
      stateRaw === 'active' || stateRaw === 'closed' || stateRaw === 'stale'
        ? stateRaw
        : 'stale'

    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      runtimeId: String(row.runtime_id),
      kind: row.kind as WindowKind,
      pid: row.pid === null || row.pid === undefined ? null : Number(row.pid),
      hwnd: row.hwnd === null || row.hwnd === undefined ? null : String(row.hwnd),
      startedBy: row.started_by as ManagedWindowRecord['startedBy'],
      trackedAt: String(row.tracked_at),
      lastSeenAt: String(row.last_seen_at),
      state
    }
  }

  private map(row: Record<string, unknown>, ports: WorkspacePortRecord[]): WorkspaceRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      description: row.description ? String(row.description) : null,
      baseImage: String(row.base_image),
      status: row.status as WorkspaceRecord['status'],
      containerName: String(row.container_name),
      volumeName: String(row.volume_name),
      mcpTools: JSON.parse(String(row.mcp_tools_json ?? '[]')) as string[],
      ports,
      layoutPresetLegacy: row.layout_preset_json ? String(row.layout_preset_json) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      lastStartedAt: row.last_started_at ? String(row.last_started_at) : null
    }
  }
}
