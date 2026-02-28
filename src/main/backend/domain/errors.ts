import type { AppErrorPayload, ErrorCategory } from '../../../shared/contracts'

export class AppError extends Error {
  readonly category: ErrorCategory
  readonly userMessage: string
  readonly technicalDetail?: string
  readonly context?: Record<string, unknown>

  constructor(payload: AppErrorPayload) {
    super(payload.userMessage)
    this.name = 'AppError'
    this.category = payload.category
    this.userMessage = payload.userMessage
    this.technicalDetail = payload.technicalDetail
    this.context = payload.context
  }

  toPayload(): AppErrorPayload {
    return {
      category: this.category,
      userMessage: this.userMessage,
      technicalDetail: this.technicalDetail,
      context: this.context
    }
  }
}

export function asAppError(error: unknown, fallback: AppErrorPayload): AppError {
  if (error instanceof AppError) {
    return error
  }

  if (error instanceof Error) {
    return new AppError({
      ...fallback,
      technicalDetail: error.message
    })
  }

  return new AppError(fallback)
}
