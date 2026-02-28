import { ipcMain } from 'electron'
import type { IpcChannel, IpcResult } from '../../../shared/contracts'
import { AppError, asAppError } from '../domain/errors'

export interface IpcHandlerRegistry {
  register<TPayload, TResult>(channel: IpcChannel, handler: (payload: TPayload) => Promise<TResult>): void
}

export class IpcDispatcher implements IpcHandlerRegistry {
  register<TPayload, TResult>(channel: IpcChannel, handler: (payload: TPayload) => Promise<TResult>): void {
    ipcMain.handle(channel, async (_event, payload: TPayload): Promise<IpcResult<TResult>> => {
      try {
        const data = await handler(payload)
        return { ok: true, data }
      } catch (error: unknown) {
        const appError = error instanceof AppError
          ? error
          : asAppError(error, {
              category: 'IntegrationError',
              userMessage: 'Unexpected IPC error.'
            })

        return {
          ok: false,
          error: appError.toPayload()
        }
      }
    })
  }
}
