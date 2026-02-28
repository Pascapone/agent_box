import type { LogsRepository } from '../repositories/logs.repository'
import { redactSensitive } from '../utils/redaction'

export class LoggingModule {
  constructor(private readonly logsRepository: LogsRepository) {}

  logApp(level: 'info' | 'warn' | 'error', category: string, message: string, context?: Record<string, unknown>): void {
    this.logsRepository.insertAppLog({
      level,
      category,
      message: redactSensitive(message),
      context
    })
  }

  logWorkspace(workspaceId: string, level: 'info' | 'warn' | 'error', category: string, message: string, context?: Record<string, unknown>): void {
    this.logsRepository.insertWorkspaceLog(workspaceId, {
      level,
      category,
      message: redactSensitive(message),
      context
    })
  }

  runRetention(days = 30): void {
    this.logsRepository.purgeOlderThan(days)
  }
}
