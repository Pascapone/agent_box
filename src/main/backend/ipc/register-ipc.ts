import { app } from 'electron'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import type {
  IpcResult,
  GitHubOverlordPublishInput,
  LayoutManagedWindowScope,
  SaveLayoutPresetInput,
  WorkspaceRepoBindingUpsertInput,
  WorkspaceRepoBindingDeleteInput,
  GitHubRepoTokenInput,
  McpToolCreateInput,
  McpToolUpdateInput,
  SettingsUpdateInput,
  WorkspacePortAvailabilityInput,
  WorkspacePortMapping,
  WorkspaceCreateInput,
  WorkspaceDeleteInput
} from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import { createDatabase, runMigrations } from '../persistence/database'
import { IpcDispatcher } from './dispatcher'
import { WorkspaceRepository } from '../repositories/workspace.repository'
import { SettingsRepository } from '../repositories/settings.repository'
import { LogsRepository } from '../repositories/logs.repository'
import { McpToolRepository } from '../repositories/mcp.repository'
import { GitHubRepository } from '../repositories/github.repository'
import { RuntimeAdapterDockerCli } from '../runtime/docker-runtime'
import { NodeCommandRunner } from '../runtime/command-runner'
import { LoggingModule } from '../services/logging.module'
import { VSCodeConnector } from '../adapters/vscode-connector'
import { ShellConnector } from '../adapters/shell-connector'
import { SettingsModule } from '../services/settings.module'
import { WorkspaceModule } from '../services/workspace.module'
import { MCPModule } from '../services/mcp.module'
import { SecretStore } from '../adapters/secret-store'
import { WindowManager } from '../adapters/window-manager'
import { LayoutModule } from '../services/layout.module'
import { GitHubModule } from '../services/github.module'
import {
  ensureBoolean,
  ensureNumber,
  ensureObject,
  ensureOptionalString,
  ensureStringRecord,
  ensureString,
  ensureStringArray
} from '../utils/validators'
import { PortPolicyService } from '../services/port-policy.service'

export interface BackendContext {
  workspaceModule: WorkspaceModule
  loggingModule: LoggingModule
}

function validatePortMapping(input: unknown): WorkspacePortMapping {
  const object = ensureObject(input, 'workspace port mapping must be an object.')
  const protocolRaw = object.protocol === undefined ? 'tcp' : ensureString(object.protocol, 'protocol')
  if (protocolRaw !== 'tcp' && protocolRaw !== 'udp') {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "protocol" must be tcp or udp.'
    })
  }

  return {
    hostPort: ensureNumber(object.hostPort, 'hostPort'),
    containerPort: ensureNumber(object.containerPort, 'containerPort'),
    protocol: protocolRaw
  }
}

function validateWorkspaceCreate(input: unknown): WorkspaceCreateInput {
  const object = ensureObject(input, 'workspace.create payload must be an object.')
  const rawPorts = object.ports
  if (rawPorts !== undefined && !Array.isArray(rawPorts)) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "ports" must be an array.'
    })
  }

  return {
    name: ensureString(object.name, 'name'),
    description: ensureOptionalString(object.description, 'description'),
    baseImage: ensureString(object.baseImage, 'baseImage'),
    ports: rawPorts === undefined ? [] : rawPorts.map((entry) => validatePortMapping(entry)),
    environment: object.environment === undefined ? undefined : ensureStringRecord(object.environment, 'environment'),
    startupCommand: ensureOptionalString(object.startupCommand, 'startupCommand'),
    importPath: ensureOptionalString(object.importPath, 'importPath')
  }
}

function validateWorkspacePortAvailability(input: unknown): WorkspacePortAvailabilityInput {
  const object = ensureObject(input, 'workspace.portAvailability payload must be an object.')
  if (!Array.isArray(object.ports)) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "ports" must be an array.'
    })
  }

  return {
    ports: object.ports.map((entry) => validatePortMapping(entry)),
    excludeWorkspaceId: ensureOptionalString(object.excludeWorkspaceId, 'excludeWorkspaceId')
  }
}

function validateWorkspaceDelete(input: unknown): WorkspaceDeleteInput {
  const object = ensureObject(input, 'workspace.delete payload must be an object.')
  return {
    id: ensureString(object.id, 'id'),
    confirmationName: ensureString(object.confirmationName, 'confirmationName')
  }
}

function validateSettingsUpdate(input: unknown): SettingsUpdateInput {
  const object = ensureObject(input, 'settings.update payload must be an object.')
  const output: SettingsUpdateInput = {}

  if (object.vscodePath !== undefined) {
    output.vscodePath = object.vscodePath === null ? null : ensureString(object.vscodePath, 'vscodePath')
  }
  if (object.vscodeAutoDetect !== undefined) {
    output.vscodeAutoDetect = ensureBoolean(object.vscodeAutoDetect, 'vscodeAutoDetect')
  }
  if (object.defaultBaseImage !== undefined) {
    output.defaultBaseImage = ensureString(object.defaultBaseImage, 'defaultBaseImage')
  }
  if (object.defaultWorkspacePath !== undefined) {
    output.defaultWorkspacePath = ensureString(object.defaultWorkspacePath, 'defaultWorkspacePath')
  }

  return output
}

function validateMcpCreate(input: unknown): McpToolCreateInput {
  const object = ensureObject(input, 'mcpTool.create payload must be an object.')
  return {
    name: ensureString(object.name, 'name'),
    command: ensureString(object.command, 'command'),
    args: object.args === undefined ? [] : ensureStringArray(object.args, 'args'),
    secretValue: ensureOptionalString(object.secretValue, 'secretValue')
  }
}

function validateMcpUpdate(input: unknown): McpToolUpdateInput {
  const object = ensureObject(input, 'mcpTool.update payload must be an object.')
  const status = object.status
  if (status !== undefined && status !== 'running' && status !== 'stopped' && status !== 'error') {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "status" must be running, stopped or error.'
    })
  }

  return {
    id: ensureString(object.id, 'id'),
    name: object.name === undefined ? undefined : ensureString(object.name, 'name'),
    command: object.command === undefined ? undefined : ensureString(object.command, 'command'),
    args: object.args === undefined ? undefined : ensureStringArray(object.args, 'args'),
    status: status as McpToolUpdateInput['status']
  }
}

function validateLayoutWorkspacePayload(input: unknown): { workspaceId: string; scope?: LayoutManagedWindowScope } {
  const object = ensureObject(input, 'layout payload must be an object.')
  const scope = ensureOptionalString(object.scope, 'scope')
  if (scope !== undefined && scope !== 'managed' && scope !== 'all') {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "scope" must be managed or all.'
    })
  }

  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    scope: scope as LayoutManagedWindowScope | undefined
  }
}

function validateLayoutPresetPayload(input: unknown): { workspaceId: string; presetId: string } {
  const object = ensureObject(input, 'layout preset payload must be an object.')
  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    presetId: ensureString(object.presetId, 'presetId')
  }
}

function validateLayoutPresetSavePayload(input: unknown): { workspaceId: string; input: SaveLayoutPresetInput } {
  const object = ensureObject(input, 'layout preset save payload must be an object.')
  const rawInput = ensureObject(object.input, 'layout preset save input must be an object.')
  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    input: {
      presetId: ensureOptionalString(rawInput.presetId, 'presetId'),
      name: ensureString(rawInput.name, 'name'),
      selectedRuntimeIds: ensureStringArray(rawInput.selectedRuntimeIds, 'selectedRuntimeIds')
    }
  }
}

function validateGithubWorkspaceBinding(input: unknown): WorkspaceRepoBindingUpsertInput {
  const object = ensureObject(input, 'github.workspaceRepo.bind payload must be an object.')
  const accessMode = ensureString(object.accessMode, 'accessMode')
  if (accessMode !== 'read' && accessMode !== 'write') {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "accessMode" must be read or write.'
    })
  }

  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    installationId: ensureNumber(object.installationId, 'installationId'),
    owner: ensureString(object.owner, 'owner'),
    repo: ensureString(object.repo, 'repo'),
    accessMode
  }
}

function validateGithubWorkspaceBindingDelete(input: unknown): WorkspaceRepoBindingDeleteInput {
  const object = ensureObject(input, 'github.workspaceRepo.unbind payload must be an object.')
  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    owner: ensureString(object.owner, 'owner'),
    repo: ensureString(object.repo, 'repo')
  }
}

function validateGithubRepoTokenInput(input: unknown): GitHubRepoTokenInput {
  const object = ensureObject(input, 'github.auth.tokenForRepo payload must be an object.')
  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    owner: ensureString(object.owner, 'owner'),
    repo: ensureString(object.repo, 'repo')
  }
}

function validateGithubOverlordPublishInput(input: unknown): GitHubOverlordPublishInput {
  const object = ensureObject(input, 'github.overlord payload must be an object.')
  const summary = ensureOptionalString(object.summary, 'summary')
  const reportPath = ensureOptionalString(object.reportPath, 'reportPath')
  if (!summary && !reportPath) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Either "summary" or "reportPath" must be provided.'
    })
  }

  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    installationId: ensureNumber(object.installationId, 'installationId'),
    owner: ensureString(object.owner, 'owner'),
    repo: ensureString(object.repo, 'repo'),
    baseBranch: ensureString(object.baseBranch, 'baseBranch'),
    sessionId: ensureString(object.sessionId, 'sessionId'),
    title: ensureString(object.title, 'title'),
    summary,
    reportPath,
    repoPath: ensureOptionalString(object.repoPath, 'repoPath')
  }
}

function validateGithubOverlordStatusInput(input: unknown): { workspaceId: string; sessionId: string } {
  const object = ensureObject(input, 'github.overlord.publish.status payload must be an object.')
  return {
    workspaceId: ensureString(object.workspaceId, 'workspaceId'),
    sessionId: ensureString(object.sessionId, 'sessionId')
  }
}

async function unwrapModuleResult<T>(resultPromise: Promise<IpcResult<T>>): Promise<T> {
  const result = await resultPromise
  if (result.ok) {
    return result.data
  }

  throw new AppError({
    category: result.error.category,
    userMessage: result.error.userMessage,
    technicalDetail: result.error.technicalDetail,
    context: result.error.context
  })
}

export function registerBackendIpc(): BackendContext {
  const dbPath = join(app.getPath('userData'), 'agent-in-a-box.sqlite')
  const database = createDatabase(dbPath)
  runMigrations(database)

  const workspaceRepository = new WorkspaceRepository(database)
  const settingsRepository = new SettingsRepository(database)
  const logsRepository = new LogsRepository(database)
  const mcpRepository = new McpToolRepository(database)
  const githubRepository = new GitHubRepository(database)

  const githubCliSourceDir = (() => {
    const candidates = [
      join(process.resourcesPath, 'tools', 'aib_github_cli'),
      join(app.getAppPath(), 'tools', 'aib_github_cli'),
      join(app.getAppPath(), '..', 'tools', 'aib_github_cli'),
      join(app.getAppPath(), '..', '..', 'tools', 'aib_github_cli'),
      join(process.cwd(), 'tools', 'aib_github_cli')
    ]

    const resolved = candidates.find((candidate) => existsSync(candidate))
    if (resolved) {
      return resolved
    }

    return candidates[candidates.length - 1]
  })()

  const runtime = new RuntimeAdapterDockerCli(new NodeCommandRunner(), {
    githubCliSourceDir
  })
  const logging = new LoggingModule(logsRepository)
  const vscodeConnector = new VSCodeConnector()
  const shellConnector = new ShellConnector()
  const portPolicyService = new PortPolicyService(workspaceRepository)
  const settingsModule = new SettingsModule(settingsRepository, runtime, vscodeConnector)
  const secretStore = new SecretStore()
  const githubModule = new GitHubModule(githubRepository, workspaceRepository, secretStore)
  const windowManager = new WindowManager()
  const workspaceModule = new WorkspaceModule(
    workspaceRepository,
    runtime,
    logging,
    vscodeConnector,
    shellConnector,
    settingsRepository,
    portPolicyService,
    windowManager,
    async () => githubModule.installStart()
  )
  const mcpModule = new MCPModule(mcpRepository, secretStore, runtime, logging)
  const layoutModule = new LayoutModule(workspaceRepository, windowManager, workspaceModule, logging)

  logging.runRetention(30)

  const dispatcher = new IpcDispatcher()

  dispatcher.register('workspace.list', async () => workspaceModule.list())
  dispatcher.register('workspace.create', async (payload) => workspaceModule.create(validateWorkspaceCreate(payload)))
  dispatcher.register('workspace.start', async (payload) => workspaceModule.start(ensureString(payload, 'id')))
  dispatcher.register('workspace.stop', async (payload) => workspaceModule.stop(ensureString(payload, 'id')))
  dispatcher.register('workspace.delete', async (payload) => workspaceModule.delete(validateWorkspaceDelete(payload)))
  dispatcher.register('workspace.connect', async (payload) => workspaceModule.connect(ensureString(payload, 'id')))
  dispatcher.register('workspace.connectShell', async (payload) => workspaceModule.connectShell(ensureString(payload, 'id')))
  dispatcher.register('workspace.portAvailability', async (payload) =>
    workspaceModule.portAvailability(validateWorkspacePortAvailability(payload))
  )

  dispatcher.register('settings.get', async () => settingsModule.getSettings())
  dispatcher.register('settings.update', async (payload) => settingsModule.updateSettings(validateSettingsUpdate(payload)))
  dispatcher.register('settings.detectVscodePath', async () => ({ vscodePath: settingsModule.detectVscodePath() }))
  dispatcher.register('docker.healthCheck', async () => runtime.healthCheck())

  dispatcher.register('mcpTool.list', async () => mcpModule.list())
  dispatcher.register('mcpTool.create', async (payload) => mcpModule.create(validateMcpCreate(payload)))
  dispatcher.register('mcpTool.update', async (payload) => mcpModule.update(validateMcpUpdate(payload)))
  dispatcher.register('mcpTool.delete', async (payload) => mcpModule.delete(ensureString(payload, 'id')))

  dispatcher.register('secret.set', async (payload) => {
    const input = ensureObject(payload, 'secret.set payload must be an object.')
    return mcpModule.setSecret(ensureString(input.key, 'key'), ensureString(input.value, 'value'))
  })
  dispatcher.register('secret.delete', async (payload) => {
    const input = ensureObject(payload, 'secret.delete payload must be an object.')
    return mcpModule.deleteSecret(ensureString(input.key, 'key'))
  })
  dispatcher.register('secret.getRef', async (payload) => mcpModule.getSecretRef(ensureString(payload, 'key')))
  dispatcher.register('debug.backendInfo', async () => ({
    pid: process.pid,
    version: app.getVersion(),
    execPath: process.execPath,
    appPath: app.getAppPath(),
    userDataPath: app.getPath('userData'),
    platform: process.platform
  }))

  dispatcher.register('layout.inventory', async (payload) => {
    const { workspaceId, scope } = validateLayoutWorkspacePayload(payload)
    return unwrapModuleResult(layoutModule.inventory(workspaceId, scope))
  })
  dispatcher.register('layout.debug.rawWindows', async (payload) => {
    const { workspaceId } = validateLayoutWorkspacePayload(payload)
    return unwrapModuleResult(layoutModule.debugRawWindows(workspaceId))
  })
  dispatcher.register('layout.preset.list', async (payload) => {
    const { workspaceId } = validateLayoutWorkspacePayload(payload)
    return unwrapModuleResult(layoutModule.listPresets(workspaceId))
  })
  dispatcher.register('layout.preset.save', async (payload) => {
    const parsed = validateLayoutPresetSavePayload(payload)
    return unwrapModuleResult(layoutModule.savePreset(parsed.workspaceId, parsed.input))
  })
  dispatcher.register('layout.preset.delete', async (payload) => {
    const { workspaceId, presetId } = validateLayoutPresetPayload(payload)
    return unwrapModuleResult(layoutModule.deletePreset(workspaceId, presetId))
  })
  dispatcher.register('layout.preset.load', async (payload) => {
    const { workspaceId, presetId } = validateLayoutPresetPayload(payload)
    return unwrapModuleResult(layoutModule.loadPreset(workspaceId, presetId))
  })
  dispatcher.register('layout.managedWindows.closeAll', async (payload) => {
    const { workspaceId } = validateLayoutWorkspacePayload(payload)
    return unwrapModuleResult(layoutModule.closeAllManagedWindows(workspaceId))
  })
  dispatcher.register('github.install.start', async () => githubModule.installStart())
  dispatcher.register('github.oauth.start', async () => githubModule.oauthStart())
  dispatcher.register('github.oauth.poll', async (payload) => githubModule.oauthPoll(ensureString(payload, 'deviceCode')))
  dispatcher.register('github.oauth.cancel', async (payload) => githubModule.oauthCancel(ensureString(payload, 'deviceCode')))
  dispatcher.register('github.connect.status', async () => githubModule.connectionStatus())
  dispatcher.register('github.installations.list', async () => githubModule.listInstallations())
  dispatcher.register('github.installation.sync', async () => githubModule.syncInstallations())
  dispatcher.register('github.repos.list', async () => githubModule.listRepos())
  dispatcher.register('github.workspaceRepo.bind', async (payload) => githubModule.bindWorkspaceRepo(validateGithubWorkspaceBinding(payload)))
  dispatcher.register('github.workspaceRepo.list', async (payload) => githubModule.listWorkspaceRepos(ensureString(payload, 'workspaceId')))
  dispatcher.register('github.workspaceRepo.unbind', async (payload) => githubModule.unbindWorkspaceRepo(validateGithubWorkspaceBindingDelete(payload)))
  dispatcher.register('github.auth.tokenForRepo', async (payload) => githubModule.tokenForRepo(validateGithubRepoTokenInput(payload)))
  dispatcher.register('github.overlord.publish.start', async (payload) =>
    githubModule.overlordPublishStart(validateGithubOverlordPublishInput(payload))
  )
  dispatcher.register('github.overlord.publish.status', async (payload) => {
    const { workspaceId, sessionId } = validateGithubOverlordStatusInput(payload)
    return githubModule.overlordPublishStatus(workspaceId, sessionId)
  })
  dispatcher.register('github.overlord.pr.createOrUpdate', async (payload) =>
    githubModule.overlordPrCreateOrUpdate(validateGithubOverlordPublishInput(payload))
  )

  return {
    workspaceModule,
    loggingModule: logging
  }
}
