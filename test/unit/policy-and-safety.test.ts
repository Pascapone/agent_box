import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../../../src/main/backend/persistence/database.js'
import { WorkspaceRepository } from '../../../src/main/backend/repositories/workspace.repository.js'
import { SettingsRepository } from '../../../src/main/backend/repositories/settings.repository.js'
import { LogsRepository } from '../../../src/main/backend/repositories/logs.repository.js'
import { WorkspaceModule } from '../../../src/main/backend/services/workspace.module.js'
import { LoggingModule } from '../../../src/main/backend/services/logging.module.js'
import { VSCodeConnector } from '../../../src/main/backend/adapters/vscode-connector.js'
import { ShellConnector } from '../../../src/main/backend/adapters/shell-connector.js'
import { redactSensitive } from '../../../src/main/backend/utils/redaction.js'
import { PortPolicyService } from '../../../src/main/backend/services/port-policy.service.js'

class RuntimeStub {
  async ensureLinuxImage(baseImage: string): Promise<void> {
    if (baseImage.includes('windows')) {
      throw new Error('windows image not allowed')
    }
  }
  async createWorkspaceRuntime(): Promise<void> {}
  async startContainer(): Promise<void> {}
  async ensureWorkspaceGithubCli(): Promise<void> {}
  async stopContainer(): Promise<void> {}
  async deleteWorkspaceRuntime() {
    return { containerDeleted: true, volumeDeleted: true }
  }
}

const db = new DatabaseSync(':memory:')
runMigrations(db)

const workspaceRepository = new WorkspaceRepository(db)
const settingsRepository = new SettingsRepository(db)
const logsRepository = new LogsRepository(db)
const logging = new LoggingModule(logsRepository)
const runtime = new RuntimeStub() as unknown as Parameters<typeof WorkspaceModule>[1]
const module = new WorkspaceModule(
  workspaceRepository,
  runtime,
  logging,
  new VSCodeConnector(),
  new ShellConnector({
    async launch(): Promise<void> {}
  }),
  settingsRepository,
  new PortPolicyService(workspaceRepository),
  {
    async getInventory(): Promise<[]> { return [] }
  } as any
)

const created = await module.create({ name: 'alpha-workspace', baseImage: 'ubuntu:22.04' })
assert.equal(created.name, 'alpha-workspace')

await assert.rejects(
  module.delete({ id: created.id, confirmationName: 'wrong-name' }),
  /Delete blocked/
)

const redacted = redactSensitive('token=abc password=def secret=ghi')
assert.equal(redacted.includes('abc'), false)
assert.equal(redacted.includes('def'), false)
assert.equal(redacted.includes('ghi'), false)

console.log('unit tests passed')
