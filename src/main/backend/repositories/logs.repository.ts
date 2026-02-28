import type { DatabaseSync } from 'node:sqlite'

export interface LogEntry {
  level: 'info' | 'warn' | 'error'
  category: string
  message: string
  context?: Record<string, unknown>
}

export class LogsRepository {
  constructor(private readonly db: DatabaseSync) {}

  insertAppLog(entry: LogEntry): void {
    this.db
      .prepare('INSERT INTO app_logs (level, category, message, context_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(entry.level, entry.category, entry.message, JSON.stringify(entry.context ?? {}), new Date().toISOString())
  }

  insertWorkspaceLog(workspaceId: string, entry: LogEntry): void {
    this.db
      .prepare('INSERT INTO workspace_logs (workspace_id, level, category, message, context_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(workspaceId, entry.level, entry.category, entry.message, JSON.stringify(entry.context ?? {}), new Date().toISOString())
  }

  purgeOlderThan(days: number): void {
    const threshold = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
    this.db.prepare('DELETE FROM app_logs WHERE created_at < ?').run(threshold)
    this.db.prepare('DELETE FROM workspace_logs WHERE created_at < ?').run(threshold)
  }
}
