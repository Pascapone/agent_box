import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { AppError } from '../domain/errors'

export interface ConnectTarget {
  workspaceName: string
  containerName: string
}

export class VSCodeConnector {
  detectWindowsVscodePath(): string | null {
    const candidates = [
      process.env.VSCODE_PATH,
      'C:\\Program Files\\Microsoft VS Code\\Code.exe',
      'C:\\Program Files (x86)\\Microsoft VS Code\\Code.exe',
      join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe'),
      join(process.env.APPDATA ?? '', 'Local', 'Programs', 'Microsoft VS Code', 'Code.exe')
    ].filter((item): item is string => Boolean(item))

    for (const path of candidates) {
      if (existsSync(path)) {
        return path
      }
    }

    return null
  }

  async connect(vscodePath: string | null, target: ConnectTarget): Promise<void> {
    const executable = vscodePath ?? this.detectWindowsVscodePath()
    if (!executable) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'VSCode executable could not be detected. Configure it in settings.'
      })
    }

    const encodedTarget = Buffer.from(target.containerName, 'utf8').toString('hex')
    const remoteAuthority = `attached-container+${encodedTarget}`
    const folderUri = `vscode-remote://${remoteAuthority}/workspace`
    await new Promise<void>((resolve, reject) => {
      const child = spawn(executable, ['--new-window', '--remote', remoteAuthority, '--folder-uri', folderUri], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      })
      child.on('error', reject)
      child.unref()
      resolve()
    }).catch((error: unknown) => {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `Failed to connect workspace ${target.workspaceName} with VSCode.`,
        technicalDetail: error instanceof Error ? error.message : String(error)
      })
    })
  }
}
