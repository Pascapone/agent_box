import { contextBridge, ipcRenderer } from 'electron'
import type { IpcApi } from '../shared/contracts'

const appApi: IpcApi = {
  workspace: {
    list: () => ipcRenderer.invoke('workspace.list'),
    create: (input) => ipcRenderer.invoke('workspace.create', input),
    start: (id) => ipcRenderer.invoke('workspace.start', id),
    stop: (id) => ipcRenderer.invoke('workspace.stop', id),
    delete: (input) => ipcRenderer.invoke('workspace.delete', input),
    connect: (id) => ipcRenderer.invoke('workspace.connect', id),
    connectShell: (id) => ipcRenderer.invoke('workspace.connectShell', id),
    portAvailability: (input) => ipcRenderer.invoke('workspace.portAvailability', input)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings.get'),
    update: (input) => ipcRenderer.invoke('settings.update', input),
    detectVscodePath: () => ipcRenderer.invoke('settings.detectVscodePath')
  },
  docker: {
    healthCheck: () => ipcRenderer.invoke('docker.healthCheck')
  },
  mcpTool: {
    list: () => ipcRenderer.invoke('mcpTool.list'),
    create: (input) => ipcRenderer.invoke('mcpTool.create', input),
    update: (input) => ipcRenderer.invoke('mcpTool.update', input),
    delete: (id) => ipcRenderer.invoke('mcpTool.delete', id)
  },
  secret: {
    set: (input) => ipcRenderer.invoke('secret.set', input),
    delete: (input) => ipcRenderer.invoke('secret.delete', input),
    getRef: (key) => ipcRenderer.invoke('secret.getRef', key)
  },
  debug: {
    backendInfo: () => ipcRenderer.invoke('debug.backendInfo')
  },
  layout: {
    inventory: (workspaceId, scope) => ipcRenderer.invoke('layout.inventory', { workspaceId, scope }),
    debugRawWindows: (workspaceId) => ipcRenderer.invoke('layout.debug.rawWindows', { workspaceId }),
    listPresets: (workspaceId) => ipcRenderer.invoke('layout.preset.list', { workspaceId }),
    savePreset: (workspaceId, input) => ipcRenderer.invoke('layout.preset.save', { workspaceId, input }),
    deletePreset: (workspaceId, presetId) => ipcRenderer.invoke('layout.preset.delete', { workspaceId, presetId }),
    loadPreset: (workspaceId, presetId) => ipcRenderer.invoke('layout.preset.load', { workspaceId, presetId }),
    closeAllManaged: (workspaceId) => ipcRenderer.invoke('layout.managedWindows.closeAll', { workspaceId })
  },
  github: {
    installStart: () => ipcRenderer.invoke('github.install.start'),
    oauthStart: () => ipcRenderer.invoke('github.oauth.start'),
    oauthPoll: (deviceCode) => ipcRenderer.invoke('github.oauth.poll', deviceCode),
    oauthCancel: (deviceCode) => ipcRenderer.invoke('github.oauth.cancel', deviceCode),
    connectStatus: () => ipcRenderer.invoke('github.connect.status'),
    listInstallations: () => ipcRenderer.invoke('github.installations.list'),
    syncInstallations: () => ipcRenderer.invoke('github.installation.sync'),
    listRepos: () => ipcRenderer.invoke('github.repos.list'),
    bindWorkspaceRepo: (input) => ipcRenderer.invoke('github.workspaceRepo.bind', input),
    listWorkspaceRepos: (workspaceId) => ipcRenderer.invoke('github.workspaceRepo.list', workspaceId),
    unbindWorkspaceRepo: (input) => ipcRenderer.invoke('github.workspaceRepo.unbind', input),
    tokenForRepo: (input) => ipcRenderer.invoke('github.auth.tokenForRepo', input),
    overlordPublishStart: (input) => ipcRenderer.invoke('github.overlord.publish.start', input),
    overlordPublishStatus: (workspaceId, sessionId) =>
      ipcRenderer.invoke('github.overlord.publish.status', { workspaceId, sessionId }),
    overlordPrCreateOrUpdate: (input) => ipcRenderer.invoke('github.overlord.pr.createOrUpdate', input)
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('appApi', appApi)
} else {
  ; (window as unknown as { appApi: IpcApi }).appApi = appApi
}
