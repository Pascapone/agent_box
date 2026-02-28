import { createHash } from 'node:crypto'

const secrets = new Map<string, string>()

function toRef(key: string): string {
  const digest = createHash('sha256').update(key).digest('hex').slice(0, 16)
  return `secret://${digest}`
}

export class SecretStore {
  set(key: string, value: string): string {
    secrets.set(key, value)
    return toRef(key)
  }

  delete(key: string): void {
    secrets.delete(key)
  }

  getRef(key: string): { key: string; ref: string; exists: boolean } {
    return {
      key,
      ref: toRef(key),
      exists: secrets.has(key)
    }
  }
}
