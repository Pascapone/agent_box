import net from 'node:net'
import type {
  WorkspacePortAvailability,
  WorkspacePortMapping
} from '../../../shared/contracts'
import type { WorkspaceRepository } from '../repositories/workspace.repository'

interface PortCheckOptions {
  excludeWorkspaceId?: string
}

export class PortPolicyService {
  constructor(private readonly workspaceRepository: WorkspaceRepository) {}

  async getAvailability(
    requestedPorts: WorkspacePortMapping[],
    options: PortCheckOptions = {}
  ): Promise<WorkspacePortAvailability[]> {
    const checks = requestedPorts.map(async (port) => {
      const conflictWorkspaceId = this.workspaceRepository.findConflictingWorkspaceId(
        port.hostPort,
        port.protocol,
        options.excludeWorkspaceId
      )

      if (conflictWorkspaceId) {
        return {
          hostPort: port.hostPort,
          containerPort: port.containerPort,
          protocol: port.protocol,
          available: false,
          reason: 'workspace_conflict' as const,
          conflictingWorkspaceId: conflictWorkspaceId
        }
      }

      const hostPortAvailable = await this.isHostPortAvailable(port.hostPort)
      if (!hostPortAvailable) {
        return {
          hostPort: port.hostPort,
          containerPort: port.containerPort,
          protocol: port.protocol,
          available: false,
          reason: 'host_in_use' as const
        }
      }

      return {
        hostPort: port.hostPort,
        containerPort: port.containerPort,
        protocol: port.protocol,
        available: true
      }
    })

    return Promise.all(checks)
  }

  private isHostPortAvailable(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = net.createServer()
      server.once('error', () => resolve(false))
      server.once('listening', () => {
        server.close(() => resolve(true))
      })

      server.listen(port, '127.0.0.1')
    })
  }
}
