import { app, BrowserWindow, dialog, shell } from 'electron'
import { join } from 'node:path'
import { registerBackendIpc } from './backend/ipc/register-ipc'
import { TrayManager } from './tray/tray-manager'
import type { LoggingModule } from './backend/services/logging.module'
import { loadProjectEnv } from './bootstrap-env'

loadProjectEnv()

let mainWindow: BrowserWindow | null = null
let trayManager: TrayManager | null = null
let loggingModule: LoggingModule | null = null
let isQuitting = false

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Documented exception: keep sandbox off so preload IPC bridge is stable across dev/prod packaging.
      sandbox: false,
      webSecurity: true
    }
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const rendererUrl = process.env.ELECTRON_RENDERER_URL
    if (rendererUrl && url.startsWith(rendererUrl)) {
      return
    }

    event.preventDefault()
  })

  window.webContents.on('before-input-event', (_event, input) => {
    const key = input.key.toLowerCase()
    const openWithCtrlShift = input.control && input.shift && key === 'i'
    const openWithF12 = key === 'f12'
    if (!openWithCtrlShift && !openWithF12) {
      return
    }

    if (window.webContents.isDevToolsOpened()) {
      window.webContents.closeDevTools()
      return
    }
    window.webContents.openDevTools({ mode: 'detach' })
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    loggingModule?.logApp('error', 'electron.render-process-gone', 'Renderer process exited unexpectedly.', {
      reason: details.reason,
      exitCode: details.exitCode
    })
  })

  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    loggingModule?.logApp('error', 'electron.did-fail-load', 'Renderer failed to load.', {
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame
    })
  })

  window.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      loggingModule?.logApp('warn', 'renderer.console', message, {
        line,
        sourceId,
        level
      })
    }
  })

  window.on('close', (event) => {
    if (isQuitting) {
      return
    }

    if (!trayManager) {
      return
    }

    event.preventDefault()
    trayManager?.showFirstCloseHint()
    window.hide()
  })

  window.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
    window.webContents.openDevTools({ mode: 'detach' })
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow()
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show()
  }
  mainWindow.focus()
}

function openMainWindowFromTray(): void {
  // On Windows virtual desktops, focusing an existing window can switch to another desktop.
  // Recreate the window so it opens on the desktop where the tray interaction happened.
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy()
    mainWindow = null
  }

  mainWindow = createWindow()
  mainWindow.show()
  mainWindow.focus()
}

function quitApplication(): void {
  isQuitting = true
  app.quit()
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    try {
      const backend = registerBackendIpc()
      loggingModule = backend.loggingModule
      trayManager = new TrayManager({
        workspaceModule: backend.workspaceModule,
        loggingModule: backend.loggingModule,
        openMainWindowFromTray,
        quitApplication
      })
      mainWindow = createWindow()

      app.on('activate', () => {
        showMainWindow()
      })
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error)
      dialog.showErrorBox('Startup failed', `Main process initialization failed.\n${detail}`)
      app.quit()
    }
  })

  app.on('before-quit', () => {
    isQuitting = true
    trayManager?.destroy()
  })

  // Keep process alive when all windows are closed so tray-first mode can continue running.
  app.on('window-all-closed', () => {})
}
