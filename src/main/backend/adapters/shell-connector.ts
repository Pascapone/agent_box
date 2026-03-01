import { spawn } from 'node:child_process'
import { AppError } from '../domain/errors'

export interface ShellConnectTarget {
  workspaceName: string
  containerName: string
}

export interface ShellLauncherStrategy {
  launch(command: string): Promise<void>
}

class WindowsPowerShellLauncher implements ShellLauncherStrategy {
  async launch(command: string): Promise<void> {
    const encodedCommand = Buffer.from(command, 'utf16le').toString('base64')
    const launcherScript =
      `Start-Process -FilePath 'powershell.exe' ` +
      `-ArgumentList @('-NoExit', '-EncodedCommand', '${encodedCommand}') ` +
      `-WindowStyle Normal`

    await new Promise<void>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', launcherScript], {
        stdio: 'ignore',
        windowsHide: true
      })

      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) {
          resolve()
          return
        }

        reject(new Error(`Shell launcher exited with code ${code ?? 'unknown'}.`))
      })
    })
  }
}

class UnsupportedShellLauncher implements ShellLauncherStrategy {
  constructor(private readonly platform: string) { }

  launch(_command: string): Promise<void> {
    return Promise.reject(new Error(`Shell launcher is not implemented for platform "${this.platform}".`))
  }
}

function createDefaultShellLauncher(): ShellLauncherStrategy {
  if (process.platform === 'win32') {
    return new WindowsPowerShellLauncher()
  }

  return new UnsupportedShellLauncher(process.platform)
}

export class ShellConnector {
  constructor(private readonly launcher: ShellLauncherStrategy = createDefaultShellLauncher()) { }

  async connect(target: ShellConnectTarget): Promise<void> {
    const dockerCommand = this.buildDockerShellCommand(target)

    await this.launcher.launch(dockerCommand).catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error)
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `Failed to open shell for workspace ${target.workspaceName}: ${detail}`,
        technicalDetail: detail
      })
    })
  }

  private buildDockerShellCommand(target: ShellConnectTarget): string {
    return `$host.ui.RawUI.WindowTitle = 'Workspace: ${target.workspaceName}'; & docker exec -it ${target.containerName} sh -lc 'if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi'`
  }
}
