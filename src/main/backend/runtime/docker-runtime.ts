import type { DockerHealth } from '../../../shared/contracts'
import type { WorkspacePortMapping } from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import type { CommandRunner } from './command-runner'

export interface RuntimeWorkspaceConfig {
  containerName: string
  volumeName: string
  baseImage: string
  ports?: WorkspacePortMapping[]
  environment?: Record<string, string>
}

export class RuntimeAdapterDockerCli {
  constructor(private readonly runner: CommandRunner) {}

  async healthCheck(): Promise<DockerHealth> {
    const result = await this.runner.run('docker', ['version', '--format', '{{json .}}'])
    if (result.code !== 0) {
      return {
        healthy: false,
        detail: result.stderr || result.stdout || 'Docker CLI unavailable'
      }
    }

    return {
      healthy: true,
      detail: result.stdout
    }
  }

  async ensureLinuxImage(baseImage: string): Promise<void> {
    let inspect = await this.runner.run('docker', ['image', 'inspect', baseImage, '--format', '{{.Os}}'])
    if (inspect.code !== 0) {
      const inspectDetail = inspect.stderr || inspect.stdout
      if (this.isInvalidImageReference(inspectDetail)) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Image reference "${baseImage}" is invalid. Please check name and tag.`,
          technicalDetail: inspectDetail
        })
      }

      const pull = await this.runner.run('docker', ['pull', baseImage])
      if (pull.code !== 0) {
        throw new AppError({
          category: 'RuntimeError',
          userMessage: `Image ${baseImage} was not found locally and could not be pulled from a registry (e.g. Docker Hub).`,
          technicalDetail: pull.stderr || pull.stdout || inspectDetail
        })
      }

      inspect = await this.runner.run('docker', ['image', 'inspect', baseImage, '--format', '{{.Os}}'])
      if (inspect.code !== 0) {
        throw new AppError({
          category: 'RuntimeError',
          userMessage: `Could not inspect image ${baseImage} after download.`,
          technicalDetail: inspect.stderr || inspect.stdout
        })
      }
    }

    if (!inspect.stdout.toLowerCase().includes('linux')) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'Only Linux-based Docker images are allowed.',
        technicalDetail: `Image OS: ${inspect.stdout}`
      })
    }
  }

  private isInvalidImageReference(detail: string): boolean {
    const message = detail.toLowerCase()
    return message.includes('invalid reference format') || message.includes('invalid tag')
  }

  async createWorkspaceRuntime(config: RuntimeWorkspaceConfig): Promise<void> {
    await this.runOrThrow('docker', ['volume', 'create', config.volumeName], 'Failed to create workspace volume.')

    const portArgs = (config.ports ?? []).flatMap((port) => {
      const protocolSegment = port.protocol === 'tcp' ? '' : `/${port.protocol}`
      return ['-p', `${port.hostPort}:${port.containerPort}${protocolSegment}`]
    })
    const environmentArgs = Object.entries(config.environment ?? {}).flatMap(([key, value]) => ['--env', `${key}=${value}`])

    await this.runOrThrow(
      'docker',
      [
        'container',
        'create',
        '--name',
        config.containerName,
        '-v',
        `${config.volumeName}:/workspace`,
        ...environmentArgs,
        ...portArgs,
        config.baseImage,
        'tail',
        '-f',
        '/dev/null'
      ],
      'Failed to create workspace container.'
    )
  }

  async startContainer(containerName: string): Promise<void> {
    await this.runOrThrow('docker', ['container', 'start', containerName], 'Failed to start workspace container.')
  }

  async stopContainer(containerName: string): Promise<void> {
    await this.runOrThrow('docker', ['container', 'stop', containerName], 'Failed to stop workspace container.')
  }

  async deleteWorkspaceRuntime(containerName: string, volumeName: string): Promise<{ containerDeleted: boolean; volumeDeleted: boolean }> {
    const removeContainer = await this.runner.run('docker', ['container', 'rm', '-f', containerName])
    const removeVolume = await this.runner.run('docker', ['volume', 'rm', volumeName])

    return {
      containerDeleted: removeContainer.code === 0,
      volumeDeleted: removeVolume.code === 0
    }
  }

  async ensureWrapperRunning(wrapperName: string): Promise<void> {
    const inspect = await this.runner.run('docker', ['container', 'inspect', wrapperName, '--format', '{{.State.Running}}'])
    if (inspect.code === 0 && inspect.stdout === 'true') {
      return
    }

    if (inspect.code !== 0) {
      await this.runOrThrow(
        'docker',
        ['container', 'run', '-d', '--name', wrapperName, 'alpine:3.20', 'tail', '-f', '/dev/null'],
        'Failed to start MCP wrapper container.'
      )
      return
    }

    await this.runOrThrow('docker', ['container', 'start', wrapperName], 'Failed to start MCP wrapper container.')
  }

  async restartWrapper(wrapperName: string): Promise<void> {
    await this.runOrThrow('docker', ['container', 'restart', wrapperName], 'Failed to restart MCP wrapper container.')
  }

  private async runOrThrow(command: string, args: string[], userMessage: string): Promise<void> {
    const result = await this.runner.run(command, args)
    if (result.code !== 0) {
      throw new AppError({
        category: 'RuntimeError',
        userMessage,
        technicalDetail: result.stderr || result.stdout
      })
    }
  }
}
