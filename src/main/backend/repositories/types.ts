import type { WorkspaceStatus } from '../../../shared/contracts'
import type { WorkspacePortProtocol } from '../../../shared/contracts'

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
