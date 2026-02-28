import type { IpcApi } from '../../../shared/contracts'

declare global {
  interface Window {
    appApi: IpcApi
  }
}

export {}
