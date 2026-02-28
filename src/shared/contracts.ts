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

export interface Workspace {
  id: string
  name: string
  description?: string
  baseImage: string
  status: WorkspaceStatus
  uptime?: string
  mcpTools?: string[]
  ports?: WorkspacePortMapping[]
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
}
