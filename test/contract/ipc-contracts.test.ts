import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from '../../../src/main/backend/persistence/database.js'
import { WorkspaceRepository } from '../../../src/main/backend/repositories/workspace.repository.js'
import { SettingsRepository } from '../../../src/main/backend/repositories/settings.repository.js'
import { LogsRepository } from '../../../src/main/backend/repositories/logs.repository.js'
import { McpToolRepository } from '../../../src/main/backend/repositories/mcp.repository.js'
import { WorkspaceModule } from '../../../src/main/backend/services/workspace.module.js'
import { SettingsModule } from '../../../src/main/backend/services/settings.module.js'
import { MCPModule } from '../../../src/main/backend/services/mcp.module.js'
import { LoggingModule } from '../../../src/main/backend/services/logging.module.js'
import { VSCodeConnector } from '../../../src/main/backend/adapters/vscode-connector.js'
import { ShellConnector } from '../../../src/main/backend/adapters/shell-connector.js'
import { SecretStore } from '../../../src/main/backend/adapters/secret-store.js'
import { PortPolicyService } from '../../../src/main/backend/services/port-policy.service.js'

class RuntimeContractStub {
  async healthCheck() {
    return { healthy: true, detail: 'ok' }
  }
  async ensureLinuxImage(): Promise<void> {}
  async createWorkspaceRuntime(): Promise<void> {}
  async startContainer(): Promise<void> {}
  async ensureWorkspaceGithubCli(): Promise<void> {}
  async stopContainer(): Promise<void> {}
  async deleteWorkspaceRuntime() {
    return { containerDeleted: true, volumeDeleted: true }
  }
  async ensureWrapperRunning(): Promise<void> {}
}

const db = new DatabaseSync(':memory:')
runMigrations(db)
const runtime = new RuntimeContractStub()
const workspaceModule = new WorkspaceModule(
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
const settingsModule = new SettingsModule(
  new SettingsRepository(db),
  runtime as unknown as Parameters<typeof SettingsModule>[1],
  new VSCodeConnector()
)
const mcpModule = new MCPModule(
  new McpToolRepository(db),
  new SecretStore(),
  runtime as unknown as Parameters<typeof MCPModule>[2],
  new LoggingModule(new LogsRepository(db))
)

const workspace = await workspaceModule.create({ name: 'contract-workspace', baseImage: 'ubuntu:22.04' })
assert.equal(typeof workspace.id, 'string')
assert.equal(typeof workspace.name, 'string')
assert.ok(['running', 'stopped', 'error', 'idle'].includes(workspace.status))

const settings = await settingsModule.getSettings()
assert.equal(typeof settings.defaultBaseImage, 'string')
assert.equal(typeof settings.defaultWorkspacePath, 'string')
assert.ok(['healthy', 'unhealthy'].includes(settings.dockerStatus))

const tool = await mcpModule.create({ name: 'contract-tool', command: 'echo', args: ['ok'] })
assert.equal(typeof tool.id, 'string')
assert.equal(Array.isArray(tool.args), true)
assert.equal(typeof tool.command, 'string')

console.log('contract tests passed')

