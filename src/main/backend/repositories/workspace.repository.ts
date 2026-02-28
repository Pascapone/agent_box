import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { WorkspacePortMapping, WorkspacePortProtocol } from '../../../shared/contracts'
import type { WorkspacePortRecord, WorkspaceRecord } from './types'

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
}

export class WorkspaceRepository {
  constructor(private readonly db: DatabaseSync) {}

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
      (id, name, description, base_image, status, container_name, volume_name, mcp_tools_json, created_at, updated_at, last_started_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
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
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      lastStartedAt: row.last_started_at ? String(row.last_started_at) : null
    }
  }
}
