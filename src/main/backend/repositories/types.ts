import type { WorkspaceStatus, WindowKind } from '../../../shared/contracts'
import type { WorkspacePortProtocol } from '../../../shared/contracts'
import type { GitAccessMode } from '../../../shared/contracts'

export interface WorkspacePortRecord {
  id: string
  workspaceId: string
  hostPort: number
  containerPort: number
  protocol: WorkspacePortProtocol
}

export interface WorkspaceRecord {
  id: string
  name: string
  description: string | null
  baseImage: string
  status: WorkspaceStatus
  containerName: string
  volumeName: string
  mcpTools: string[]
  ports: WorkspacePortRecord[]
  layoutPresetLegacy: string | null
  createdAt: string
  updatedAt: string
  lastStartedAt: string | null
}

export interface LayoutPresetRecord {
  id: string
  workspaceId: string
  name: string
  slotsJson: string
  createdAt: string
  updatedAt: string
}

export interface McpToolRecord {
  id: string
  name: string
  command: string
  args: string[]
  status: 'running' | 'stopped' | 'error'
  quota: string | null
  secretRef: string | null
  createdAt: string
  updatedAt: string
}

export interface ManagedWindowRecord {
  id: string
  workspaceId: string
  runtimeId: string
  kind: WindowKind
  pid: number | null
  hwnd: string | null
  startedBy: 'connect' | 'connectShell'
  trackedAt: string
  lastSeenAt: string
  state: 'active' | 'closed' | 'stale'
}

export interface GitHubConnectionRecord {
  provider: 'github'
  appId: string
  appSlug: string | null
  appName: string | null
  apiBaseUrl: string
  privateKeyRef: string
  createdAt: string
  updatedAt: string
}

export interface GitHubInstallationRecord {
  installationId: number
  accountLogin: string
  accountType: 'User' | 'Organization' | 'Unknown'
  repositorySelection: 'all' | 'selected'
  permissionsJson: string
  createdAt: string
  updatedAt: string
}

export interface WorkspaceRepoBindingRecord {
  id: string
  workspaceId: string
  installationId: number
  owner: string
  repo: string
  accessMode: GitAccessMode
  createdAt: string
  updatedAt: string
}

export interface GitHubOAuthConnectionRecord {
  provider: 'github'
  accessTokenRef: string
  githubUserId: number | null
  tokenType: string
  scope: string
  expiresAt: string | null
  login: string | null
  createdAt: string
  updatedAt: string
}
