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
import { PortPolicyService } from '../../../src/main/backend/services/port-policy.service.js'

class RuntimeStateStub {
  public readonly states = new Map<string, 'created' | 'running' | 'stopped'>()

  async ensureLinuxImage(baseImage: string): Promise<void> {
    if (baseImage.includes('windows')) throw new Error('policy')
  }

  async createWorkspaceRuntime(config: { containerName: string }): Promise<void> {
    this.states.set(config.containerName, 'created')
  }

  async startContainer(containerName: string): Promise<void> {
    this.states.set(containerName, 'running')
  }

  async ensureWorkspaceGithubCli(): Promise<void> {}

  async stopContainer(containerName: string): Promise<void> {
    this.states.set(containerName, 'stopped')
  }

  async deleteWorkspaceRuntime(containerName: string): Promise<{ containerDeleted: boolean; volumeDeleted: boolean }> {
    this.states.delete(containerName)
    return { containerDeleted: true, volumeDeleted: true }
  }
}

const db = new DatabaseSync(':memory:')
runMigrations(db)

const runtime = new RuntimeStateStub()
const module = new WorkspaceModule(
  new WorkspaceRepository(db),
  runtime as unknown as Parameters<typeof WorkspaceModule>[1],
  new LoggingModule(new LogsRepository(db)),
  new VSCodeConnector(),
  new ShellConnector({
    async launch(): Promise<void> {}
  }),
  new SettingsRepository(db),
  new PortPolicyService(new WorkspaceRepository(db)),
  {
    async getInventory(): Promise<[]> { return [] }
  } as any
)

const created = await module.create({
  name: 'e2e-workspace',
  baseImage: 'ubuntu:22.04',
  description: 'e2e'
})
assert.equal(created.status, 'running')

const stopped = await module.stop(created.id)
assert.equal(stopped.status, 'stopped')

const started = await module.start(created.id)
assert.equal(started.status, 'running')

const deleted = await module.delete({ id: created.id, confirmationName: 'e2e-workspace' })
assert.equal(deleted.id, created.id)

console.log('e2e lifecycle tests passed')

