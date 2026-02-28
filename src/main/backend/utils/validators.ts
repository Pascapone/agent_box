import { AppError } from '../domain/errors'

export function ensureObject(value: unknown, userMessage: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError({
      category: 'ValidationError',
      userMessage
    })
  }

  return value as Record<string, unknown>
}

export function ensureString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: `Field "${field}" must be a non-empty string.`
    })
  }

  return value.trim()
}

export function ensureOptionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined
  }

  return ensureString(value, field)
}

export function ensureBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new AppError({
      category: 'ValidationError',
      userMessage: `Field "${field}" must be a boolean.`
    })
  }

  return value
}

export function ensureStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: `Field "${field}" must be a string array.`
    })
  }

  return value
}

export function ensureNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: `Field "${field}" must be a number.`
    })
  }

  return value
}

export function ensureStringRecord(value: unknown, field: string): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError({
      category: 'ValidationError',
      userMessage: `Field "${field}" must be an object with string values.`
    })
  }

  const output: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry !== 'string') {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Field "${field}.${key}" must be a string.`
      })
    }
    output[key] = entry
  }

  return output
}
