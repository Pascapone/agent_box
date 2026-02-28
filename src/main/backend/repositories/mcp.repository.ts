import type { DatabaseSync } from 'node:sqlite'
import type { McpToolRecord } from './types'

interface McpToolInsert {
  id: string
  name: string
  command: string
  args: string[]
  status: McpToolRecord['status']
  quota?: string
  secretRef?: string | null
}

export class McpToolRepository {
  constructor(private readonly db: DatabaseSync) {}

  list(): McpToolRecord[] {
    const rows = this.db.prepare('SELECT * FROM mcp_tools ORDER BY created_at DESC').all() as Record<string, unknown>[]
    return rows.map(this.map)
  }

  getById(id: string): McpToolRecord | null {
    const row = this.db.prepare('SELECT * FROM mcp_tools WHERE id = ?').get(id) as Record<string, unknown> | undefined
    return row ? this.map(row) : null
  }

  create(input: McpToolInsert): McpToolRecord {
    const now = new Date().toISOString()
    this.db
      .prepare(
        'INSERT INTO mcp_tools (id, name, command, args_json, status, quota, secret_ref, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(input.id, input.name, input.command, JSON.stringify(input.args), input.status, input.quota ?? null, input.secretRef ?? null, now, now)

    return this.getById(input.id) as McpToolRecord
  }

  update(id: string, partial: Partial<Omit<McpToolInsert, 'id'>>): McpToolRecord {
    const current = this.getById(id)
    if (!current) {
      throw new Error(`Mcp tool ${id} not found`)
    }

    const next = {
      ...current,
      ...partial,
      args: partial.args ?? current.args,
      quota: partial.quota ?? current.quota,
      secretRef: partial.secretRef === undefined ? current.secretRef : partial.secretRef
    }

    this.db
      .prepare('UPDATE mcp_tools SET name = ?, command = ?, args_json = ?, status = ?, quota = ?, secret_ref = ?, updated_at = ? WHERE id = ?')
      .run(next.name, next.command, JSON.stringify(next.args), next.status, next.quota, next.secretRef, new Date().toISOString(), id)

    return this.getById(id) as McpToolRecord
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM mcp_tools WHERE id = ?').run(id)
  }

  private map(row: Record<string, unknown>): McpToolRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      command: String(row.command),
      args: JSON.parse(String(row.args_json ?? '[]')) as string[],
      status: row.status as McpToolRecord['status'],
      quota: row.quota ? String(row.quota) : null,
      secretRef: row.secret_ref ? String(row.secret_ref) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }
}
