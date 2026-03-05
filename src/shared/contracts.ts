export type ErrorCategory =
  | 'ValidationError'
  | 'PolicyError'
  | 'RuntimeError'
  | 'IntegrationError'
  | 'PersistenceError'

export interface AppErrorPayload {
  category: ErrorCategory
  userMessage: string
  technicalDetail?: string
  context?: Record<string, unknown>
}

export type IpcSuccess<T> = { ok: true; data: T }
export type IpcFailure = { ok: false; error: AppErrorPayload }
export type IpcResult<T> = IpcSuccess<T> | IpcFailure

export type WorkspaceStatus = 'running' | 'stopped' | 'error' | 'idle'
export type WorkspacePortProtocol = 'tcp' | 'udp'

export interface WorkspacePortMapping {
  hostPort: number
  containerPort: number
  protocol: WorkspacePortProtocol
}

export interface WorkspacePortAvailability {
  hostPort: number
  containerPort: number
  protocol: WorkspacePortProtocol
  available: boolean
  reason?: 'workspace_conflict' | 'host_in_use'
  conflictingWorkspaceId?: string
}

export interface WindowBounds {
  left: number
  top: number
  width: number
  height: number
}

export type WindowKind = 'vscode' | 'shell'
export type LayoutManagedWindowScope = 'managed' | 'all'

export interface LayoutSlot {
  slotId: string
  kind: WindowKind
  bounds: WindowBounds
  captureMeta?: {
    titleSnapshot?: string
    capturedAt?: string
  }
}

export interface LayoutPreset {
  id: string
  name: string
  slots: LayoutSlot[]
  createdAt: string
  updatedAt: string
}

export interface LayoutPresetSummary {
  id: string
  name: string
  slotCount: number
  updatedAt: string
}

export interface WindowInventoryEntry {
  runtimeId: string
  kind: WindowKind
  pid?: number
  hwnd?: string
  title?: string
  bounds: WindowBounds
  source?: 'managed' | 'discovered'
}

export interface WorkspaceManagedWindow {
  workspaceId: string
  runtimeId: string
  kind: WindowKind
  pid?: number
  hwnd?: string
  startedBy: 'connect' | 'connectShell'
  trackedAt: string
  lastSeenAt: string
  state: 'active' | 'closed' | 'stale'
}

export interface RawWindowDebugEntry {
  hwnd: string
  pid: number
  processName: string
  title: string
  bounds: WindowBounds
  isVisible: boolean
  titleLength: number
  hasBounds: boolean
  matchedKind: WindowKind | null
  matchReason: string
}

export interface RawWindowDebugDiagnostic {
  count: number
  strategy: string
  sessionId?: number
  languageMode?: string
  openInputDesktopError?: number
}

export interface RawWindowDebugSnapshot {
  entries: RawWindowDebugEntry[]
  diagnostic: RawWindowDebugDiagnostic
}

export interface BackendDebugInfo {
  pid: number
  version: string
  execPath: string
  appPath: string
  userDataPath: string
  platform: string
}

export interface SaveLayoutPresetInput {
  presetId?: string
  name: string
  selectedRuntimeIds: string[]
}

export interface LayoutLoadResult {
  presetId: string
  slotResults: Array<{
    slotId: string
    kind: WindowKind
    status: 'mapped' | 'spawned' | 'failed'
    runtimeId?: string
    reason?: string
  }>
  startedCounts: {
    vscode: number
    shell: number
  }
}

export interface LayoutCloseAllResult {
  workspaceId: string
  results: Array<{
    runtimeId: string
    status: 'closed' | 'not_found' | 'failed'
    reason?: string
  }>
}

export interface Workspace {
  id: string
  name: string
  description?: string
  baseImage: string
  status: WorkspaceStatus
  uptime?: string
  mcpTools?: string[]
  ports?: WorkspacePortMapping[]
  layoutPresets?: LayoutPresetSummary[]
}

export interface WorkspaceCreateInput {
  name: string
  description?: string
  baseImage: string
  ports?: WorkspacePortMapping[]
  environment?: Record<string, string>
  startupCommand?: string
  importPath?: string
}

export interface WorkspacePortAvailabilityInput {
  ports: WorkspacePortMapping[]
  excludeWorkspaceId?: string
}

export interface WorkspaceDeleteInput {
  id: string
  confirmationName: string
}

export interface Settings {
  dockerStatus: 'healthy' | 'unhealthy'
  vscodePath: string | null
  vscodeAutoDetect: boolean
  defaultBaseImage: string
  defaultWorkspacePath: string
}

export interface SettingsUpdateInput {
  vscodePath?: string | null
  vscodeAutoDetect?: boolean
  defaultBaseImage?: string
  defaultWorkspacePath?: string
}

export type GitAccessMode = 'read' | 'write'

export interface GitHubOAuthStartResult {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

export interface GitHubOAuthPollResult {
  status: 'pending' | 'authorized' | 'expired' | 'denied'
  connected?: boolean
}

export interface GitHubInstallStartResult {
  installUrl: string
  appSlug?: string
  appName?: string
}

export interface GitHubOAuthConnectionStatus {
  connected: boolean
  authMode?: 'github_app_install' | 'github_app_oauth'
  login?: string
  installationsCount?: number
  scope?: string
  tokenType?: string
  expiresAt?: string
}

export interface GitHubInstallationSummary {
  installationId: number
  accountLogin: string
  repositorySelection: 'all' | 'selected'
}

export interface GitHubRepoSummary {
  installationId: number
  repositoryId: number
  owner: string
  name: string
  fullName: string
  private: boolean
  defaultBranch: string
}

export interface WorkspaceRepoBinding {
  id: string
  workspaceId: string
  installationId: number
  owner: string
  repo: string
  accessMode: GitAccessMode
  createdAt: string
  updatedAt: string
}

export interface WorkspaceRepoBindingUpsertInput {
  workspaceId: string
  installationId: number
  owner: string
  repo: string
  accessMode: GitAccessMode
}

export interface WorkspaceRepoBindingDeleteInput {
  workspaceId: string
  owner: string
  repo: string
}

export interface GitHubRepoTokenInput {
  workspaceId: string
  owner: string
  repo: string
}

export interface GitHubRepoToken {
  owner: string
  repo: string
  accessMode: GitAccessMode
  token: string
  expiresAt: string
}

export interface GitHubOverlordPublishInput {
  workspaceId: string
  installationId: number
  owner: string
  repo: string
  baseBranch: string
  sessionId: string
  title: string
  summary?: string
  reportPath?: string
  repoPath?: string
}

export interface GitHubPullRequestSummary {
  pullRequestNumber: number
  pullRequestUrl: string
  state: 'open' | 'closed'
  title: string
  baseBranch: string
  headBranch: string
}

export interface GitHubOverlordPublishResult {
  installationId: number
  publishBranch: string
  commitSha: string
  pullRequestNumber?: number
  pullRequestUrl?: string
}

export interface GitHubOverlordPublishStatus {
  state: 'idle' | 'running' | 'completed' | 'failed'
  workspaceId: string
  sessionId: string
  publishBranch?: string
  commitSha?: string
  pullRequestNumber?: number
  pullRequestUrl?: string
  error?: string
}

export interface DockerHealth {
  healthy: boolean
  detail?: string
}

export interface McpTool {
  id: string
  name: string
  command: string
  args: string[]
  status: 'running' | 'stopped' | 'error'
  quota?: string
  secretRef: string | null
}

export interface McpToolCreateInput {
  name: string
  command: string
  args?: string[]
  secretValue?: string
}

export interface McpToolUpdateInput {
  id: string
  name?: string
  command?: string
  args?: string[]
  status?: 'running' | 'stopped' | 'error'
}

export interface SecretSetInput {
  key: string
  value: string
}

export interface SecretDeleteInput {
  key: string
}

export interface SecretRef {
  key: string
  ref: string
  exists: boolean
}

export type IpcChannel =
  | 'workspace.list'
  | 'workspace.create'
  | 'workspace.start'
  | 'workspace.stop'
  | 'workspace.delete'
  | 'workspace.connect'
  | 'workspace.connectShell'
  | 'workspace.portAvailability'
  | 'settings.get'
  | 'settings.update'
  | 'settings.detectVscodePath'
  | 'docker.healthCheck'
  | 'mcpTool.list'
  | 'mcpTool.create'
  | 'mcpTool.update'
  | 'mcpTool.delete'
  | 'secret.set'
  | 'secret.delete'
  | 'secret.getRef'
  | 'debug.backendInfo'
  | 'layout.inventory'
  | 'layout.debug.rawWindows'
  | 'layout.preset.list'
  | 'layout.preset.save'
  | 'layout.preset.delete'
  | 'layout.preset.load'
  | 'layout.managedWindows.closeAll'
  | 'github.install.start'
  | 'github.oauth.start'
  | 'github.oauth.poll'
  | 'github.oauth.cancel'
  | 'github.connect.status'
  | 'github.installations.list'
  | 'github.installation.sync'
  | 'github.repos.list'
  | 'github.workspaceRepo.bind'
  | 'github.workspaceRepo.list'
  | 'github.workspaceRepo.unbind'
  | 'github.auth.tokenForRepo'
  | 'github.overlord.publish.start'
  | 'github.overlord.publish.status'
  | 'github.overlord.pr.createOrUpdate'

export interface IpcApi {
  workspace: {
    list: () => Promise<IpcResult<Workspace[]>>
    create: (input: WorkspaceCreateInput) => Promise<IpcResult<Workspace>>
    start: (id: string) => Promise<IpcResult<Workspace>>
    stop: (id: string) => Promise<IpcResult<Workspace>>
    delete: (input: WorkspaceDeleteInput) => Promise<IpcResult<{ id: string }>>
    connect: (id: string) => Promise<IpcResult<{ id: string; connected: boolean }>>
    connectShell: (id: string) => Promise<IpcResult<{ id: string; connected: boolean }>>
    portAvailability: (input: WorkspacePortAvailabilityInput) => Promise<IpcResult<WorkspacePortAvailability[]>>
  }
  settings: {
    get: () => Promise<IpcResult<Settings>>
    update: (input: SettingsUpdateInput) => Promise<IpcResult<Settings>>
    detectVscodePath: () => Promise<IpcResult<{ vscodePath: string | null }>>
  }
  docker: {
    healthCheck: () => Promise<IpcResult<DockerHealth>>
  }
  mcpTool: {
    list: () => Promise<IpcResult<McpTool[]>>
    create: (input: McpToolCreateInput) => Promise<IpcResult<McpTool>>
    update: (input: McpToolUpdateInput) => Promise<IpcResult<McpTool>>
    delete: (id: string) => Promise<IpcResult<{ id: string }>>
  }
  secret: {
    set: (input: SecretSetInput) => Promise<IpcResult<SecretRef>>
    delete: (input: SecretDeleteInput) => Promise<IpcResult<{ key: string }>>
    getRef: (key: string) => Promise<IpcResult<SecretRef>>
  }
  debug: {
    backendInfo: () => Promise<IpcResult<BackendDebugInfo>>
  }
  layout: {
    inventory: (workspaceId: string, scope?: LayoutManagedWindowScope) => Promise<IpcResult<WindowInventoryEntry[]>>
    debugRawWindows: (workspaceId: string) => Promise<IpcResult<RawWindowDebugSnapshot>>
    listPresets: (workspaceId: string) => Promise<IpcResult<LayoutPresetSummary[]>>
    savePreset: (workspaceId: string, input: SaveLayoutPresetInput) => Promise<IpcResult<LayoutPreset>>
    deletePreset: (workspaceId: string, presetId: string) => Promise<IpcResult<{ presetId: string }>>
    loadPreset: (workspaceId: string, presetId: string) => Promise<IpcResult<LayoutLoadResult>>
    closeAllManaged: (workspaceId: string) => Promise<IpcResult<LayoutCloseAllResult>>
  }
  github: {
    installStart: () => Promise<IpcResult<GitHubInstallStartResult>>
    oauthStart: () => Promise<IpcResult<GitHubOAuthStartResult>>
    oauthPoll: (deviceCode: string) => Promise<IpcResult<GitHubOAuthPollResult>>
    oauthCancel: (deviceCode: string) => Promise<IpcResult<{ canceled: boolean }>>
    connectStatus: () => Promise<IpcResult<GitHubOAuthConnectionStatus>>
    listInstallations: () => Promise<IpcResult<GitHubInstallationSummary[]>>
    syncInstallations: () => Promise<IpcResult<{ synced: boolean; installationsCount: number }>>
    listRepos: () => Promise<IpcResult<GitHubRepoSummary[]>>
    bindWorkspaceRepo: (input: WorkspaceRepoBindingUpsertInput) => Promise<IpcResult<WorkspaceRepoBinding>>
    listWorkspaceRepos: (workspaceId: string) => Promise<IpcResult<WorkspaceRepoBinding[]>>
    unbindWorkspaceRepo: (input: WorkspaceRepoBindingDeleteInput) => Promise<IpcResult<{ removed: boolean }>>
    tokenForRepo: (input: GitHubRepoTokenInput) => Promise<IpcResult<GitHubRepoToken>>
    overlordPublishStart: (input: GitHubOverlordPublishInput) => Promise<IpcResult<GitHubOverlordPublishResult>>
    overlordPublishStatus: (workspaceId: string, sessionId: string) => Promise<IpcResult<GitHubOverlordPublishStatus>>
    overlordPrCreateOrUpdate: (input: GitHubOverlordPublishInput) => Promise<IpcResult<GitHubPullRequestSummary>>
  }
}
