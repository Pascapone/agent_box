import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function parseDotEnv(content: string): Record<string, string> {
  const parsed: Record<string, string> = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex <= 0) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    if (!key || key in parsed) {
      continue
    }

    let value = line.slice(separatorIndex + 1).trim()
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
      value = value.slice(1, -1)
    }

    parsed[key] = value
  }
  return parsed
}

export function loadProjectEnv(): void {
  const envPath = resolveEnvPath()
  if (!envPath || !existsSync(envPath)) {
    return
  }

  const raw = readFileSync(envPath, 'utf8')
  const values = parseDotEnv(raw)
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) {
      process.env[key] = value
    }
  }
}

function resolveEnvPath(): string | null {
  const candidates: string[] = []
  const explicit = process.env.AIB_ENV_FILE?.trim()
  if (explicit) {
    candidates.push(resolve(explicit))
  }

  candidates.push(resolve(process.cwd(), '.env'))

  if (process.argv[1]) {
    candidates.push(resolve(dirname(process.argv[1]), '.env'))
  }

  if (process.execPath) {
    candidates.push(resolve(dirname(process.execPath), '.env'))
  }

  const resourcesPath = process.resourcesPath?.trim()
  if (resourcesPath) {
    candidates.push(resolve(resourcesPath, '.env'))
    candidates.push(resolve(resourcesPath, '..', '.env'))
  }

  const moduleDir = dirname(fileURLToPath(import.meta.url))
  candidates.push(resolve(moduleDir, '../../.env'))
  candidates.push(resolve(moduleDir, '../../../.env'))

  const deduped = Array.from(new Set(candidates))
  for (const candidate of deduped) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return null
}
