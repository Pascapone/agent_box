import { Menu, Tray, app, dialog, nativeImage } from 'electron'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { AppError, asAppError } from '../backend/domain/errors'
import type { LoggingModule } from '../backend/services/logging.module'
import type { WorkspaceModule } from '../backend/services/workspace.module'
import type { Workspace } from '../../shared/contracts'
import type { MenuItemConstructorOptions } from 'electron'
import type { NativeImage } from 'electron'
import type { DisplayBalloonOptions } from 'electron'

interface TrayManagerOptions {
  workspaceModule: WorkspaceModule
  loggingModule: LoggingModule
  openMainWindowFromTray: () => void
  quitApplication: () => void
}

const MAX_TRAY_WORKSPACES = 10
const TRAY_ICON_FALLBACK_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAQAAAC1+jfqAAAAKElEQVR42mNkYGD4z8DAwMDAwMjIyMDAwMAQx4YGBiYgqQ0zGgAAJ+YECch3F0QAAAAASUVORK5CYII='

export class TrayManager {
  private readonly workspaceModule: WorkspaceModule
  private readonly loggingModule: LoggingModule
  private readonly openMainWindowFromTray: () => void
  private readonly quitApplication: () => void
  private readonly tray: Tray
  private readonly balloonIcon: NativeImage | null
  private closeHintShown = false
  private isRefreshing = false

  constructor(options: TrayManagerOptions) {
    this.workspaceModule = options.workspaceModule
    this.loggingModule = options.loggingModule
    this.openMainWindowFromTray = options.openMainWindowFromTray
    this.quitApplication = options.quitApplication
    this.balloonIcon = this.resolveBalloonIcon()
    this.tray = new Tray(this.resolveTrayIcon())
    this.configureTray()
  }

  showFirstCloseHint(): void {
    if (this.closeHintShown || process.platform !== 'win32') {
      return
    }

    this.closeHintShown = true
    const options: DisplayBalloonOptions = {
      title: 'Agent in a Box laeuft weiter',
      content: 'Die App wurde in den Tray minimiert. Doppelklick auf das Tray-Icon oeffnet das Hauptfenster.'
    }

    if (this.balloonIcon) {
      options.icon = this.balloonIcon
    }

    this.tray.displayBalloon(options)
  }

  async refreshMenu(): Promise<void> {
    if (this.isRefreshing) {
      return
    }

    this.isRefreshing = true
    try {
      const workspaces = await this.workspaceModule.list()
      const menu = await this.buildContextMenu(workspaces)
      this.tray.setContextMenu(menu)
    } catch (error: unknown) {
      const appError = asAppError(error, {
        category: 'IntegrationError',
        userMessage: 'Failed to refresh tray menu.'
      })
      this.loggingModule.logApp('error', 'tray.refresh', appError.userMessage, {
        technicalDetail: appError.technicalDetail
      })
      const fallbackMenu = Menu.buildFromTemplate([
        {
          label: 'Hauptfenster oeffnen',
          click: () => this.openMainWindowFromTray()
        },
        {
          label: 'App beenden',
          click: () => this.quitApplication()
        }
      ])
      this.tray.setContextMenu(fallbackMenu)
    } finally {
      this.isRefreshing = false
    }
  }

  destroy(): void {
    this.tray.destroy()
  }

  private configureTray(): void {
    this.tray.setToolTip('Agent in a Box')
    this.tray.on('double-click', () => {
      this.openMainWindowFromTray()
    })
    this.tray.on('right-click', () => {
      void this.refreshMenu()
    })
    this.tray.on('click', () => {
      // Intentional no-op: restore is mapped to double-click to avoid accidental focus steals.
    })
    void this.refreshMenu()
  }

  private async buildContextMenu(workspaces: Workspace[]): Promise<Menu> {
    const sorted = [...workspaces].sort((left, right) => {
      const leftRunning = left.status === 'running' ? 0 : 1
      const rightRunning = right.status === 'running' ? 0 : 1
      if (leftRunning !== rightRunning) {
        return leftRunning - rightRunning
      }

      return left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    })

    const visibleWorkspaces = sorted.slice(0, MAX_TRAY_WORKSPACES)
    const template: MenuItemConstructorOptions[] = [
      {
        label: 'Hauptfenster oeffnen',
        click: () => this.openMainWindowFromTray()
      },
      { type: 'separator' as const }
    ]

    if (visibleWorkspaces.length === 0) {
      template.push({
        label: 'Keine Workspaces vorhanden',
        enabled: false
      })
    } else {
      for (const workspace of visibleWorkspaces) {
        const canConnect = workspace.status === 'running'
        template.push({
          label: `${workspace.name} (${workspace.status})`,
          submenu: [
            {
              label: 'Connect',
              enabled: canConnect,
              click: () => {
                void this.runWorkspaceAction('connect', workspace.id, workspace.name)
              }
            },
            {
              label: 'Connect Shell',
              enabled: canConnect,
              click: () => {
                void this.runWorkspaceAction('connectShell', workspace.id, workspace.name)
              }
            },
            {
              label: 'Start',
              enabled: !canConnect,
              click: () => {
                void this.runWorkspaceAction('start', workspace.id, workspace.name)
              }
            },
            {
              label: 'Stop',
              enabled: canConnect,
              click: () => {
                void this.runWorkspaceAction('stop', workspace.id, workspace.name)
              }
            }
          ]
        })
      }
    }

    if (sorted.length > MAX_TRAY_WORKSPACES) {
      template.push({
        label: 'Mehr Workspaces in App anzeigen',
        click: () => this.openMainWindowFromTray()
      })
    }

    template.push(
      { type: 'separator' as const },
      {
        label: 'App beenden',
        click: () => {
          void this.handleQuitSelection()
        }
      }
    )

    return Menu.buildFromTemplate(template)
  }

  private async runWorkspaceAction(
    action: 'connect' | 'connectShell' | 'start' | 'stop',
    workspaceId: string,
    workspaceName: string
  ): Promise<void> {
    try {
      if (action === 'connect') {
        await this.workspaceModule.connect(workspaceId)
      } else if (action === 'connectShell') {
        await this.workspaceModule.connectShell(workspaceId)
      } else if (action === 'start') {
        await this.workspaceModule.start(workspaceId)
      } else {
        await this.workspaceModule.stop(workspaceId)
      }
      await this.refreshMenu()
    } catch (error: unknown) {
      const appError = asAppError(error, {
        category: 'IntegrationError',
        userMessage: `Failed to run tray action "${action}" for workspace ${workspaceName}.`
      })
      this.loggingModule.logApp('error', 'tray.workspace-action', appError.userMessage, {
        action,
        workspaceId,
        technicalDetail: appError.technicalDetail
      })
      dialog.showErrorBox('Tray-Aktion fehlgeschlagen', appError.userMessage)
    }
  }

  private async handleQuitSelection(): Promise<void> {
    const workspaces = await this.workspaceModule.list()
    const runningWorkspaces = workspaces.filter((workspace) => workspace.status === 'running')
    if (runningWorkspaces.length === 0) {
      this.quitApplication()
      return
    }

    const result = await dialog.showMessageBox({
      type: 'question',
      buttons: ['Stoppen + Beenden', 'Ohne Stoppen Beenden', 'Abbrechen'],
      defaultId: 0,
      cancelId: 2,
      title: 'App beenden',
      message: `${runningWorkspaces.length} Workspace(s) laufen noch.`,
      detail: 'Soll die App vor dem Beenden alle laufenden Workspaces stoppen?'
    })

    if (result.response === 0) {
      const stopResults = await Promise.allSettled(runningWorkspaces.map((workspace) => this.workspaceModule.stop(workspace.id)))
      const failedStops = stopResults
        .map((entry, index) => ({ entry, workspaceName: runningWorkspaces[index].name }))
        .filter((item): item is { entry: PromiseRejectedResult; workspaceName: string } => item.entry.status === 'rejected')

      if (failedStops.length > 0) {
        const detail = failedStops
          .map((item) => {
            const appError = item.entry.reason instanceof AppError
              ? item.entry.reason
              : asAppError(item.entry.reason, {
                  category: 'RuntimeError',
                  userMessage: `Failed to stop workspace ${item.workspaceName}.`
                })
            return `${item.workspaceName}: ${appError.userMessage}`
          })
          .join('\n')

        this.loggingModule.logApp('warn', 'tray.quit-stop-failed', 'Quit aborted due to workspace stop failures.', {
          failedWorkspaces: failedStops.map((item) => item.workspaceName)
        })
        dialog.showErrorBox('Beenden abgebrochen', `Mindestens ein Workspace konnte nicht gestoppt werden.\n${detail}`)
        await this.refreshMenu()
        return
      }

      this.quitApplication()
      return
    }

    if (result.response === 1) {
      this.quitApplication()
    }
  }

  private resolveTrayIcon() {
    const iconCandidates = [
      ...this.loadCustomIconCandidates(),
      join(process.resourcesPath, 'icon', 'app.ico'),
      join(process.resourcesPath, 'icon.ico'),
      join(app.getAppPath(), 'build', 'icon.ico'),
      join(app.getAppPath(), 'design', 'image.png')
    ]

    for (const candidate of iconCandidates) {
      const image = nativeImage.createFromPath(candidate)
      if (!image.isEmpty()) {
        return image.resize({ width: 16, height: 16 })
      }
    }

    return nativeImage.createFromDataURL(TRAY_ICON_FALLBACK_DATA_URL)
  }

  private resolveBalloonIcon(): NativeImage | null {
    const iconCandidates = [
      ...this.loadCustomIconCandidates(),
      join(process.resourcesPath, 'icon', 'app.ico'),
      join(process.resourcesPath, 'icon.ico'),
      join(app.getAppPath(), 'build', 'icon.ico'),
      join(app.getAppPath(), 'design', 'image.png')
    ]

    const images: NativeImage[] = []
    for (const candidate of iconCandidates) {
      const image = nativeImage.createFromPath(candidate)
      if (!image.isEmpty()) {
        images.push(image)
      }
    }

    if (images.length === 0) {
      return null
    }

    images.sort((left, right) => {
      const leftSize = left.getSize()
      const rightSize = right.getSize()
      return rightSize.width * rightSize.height - leftSize.width * leftSize.height
    })

    return images[0]
  }

  private loadCustomIconCandidates(): string[] {
    const iconDirs = [join(process.resourcesPath, 'icon'), join(app.getAppPath(), 'icon')]
    const candidates: string[] = []

    for (const iconDir of iconDirs) {
      if (!existsSync(iconDir)) {
        continue
      }

      const files = readdirSync(iconDir)
      const icoFiles = files.filter((file) => file.toLowerCase().endsWith('.ico')).map((file) => join(iconDir, file))
      const pngFiles = files.filter((file) => file.toLowerCase().endsWith('.png')).map((file) => join(iconDir, file))
      candidates.push(...icoFiles, ...pngFiles)
    }

    return candidates
  }
}
