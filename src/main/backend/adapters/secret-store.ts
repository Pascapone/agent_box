import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const ALGORITHM = 'aes-256-cbc'
const APP_DIR = path.join(os.homedir(), '.agent-in-a-box')
const STORE_PATH = path.join(APP_DIR, 'secrets.json')
// In a real production app, this key should be managed more securely (e.g., via Windows DPAPI)
// For this implementation, we use a derived key for demonstration of persistence.
const ENCRYPTION_KEY = createHash('sha256').update('agent-in-a-box-default-key').digest()

export interface SecretStoreAdapter {
  set(key: string, value: string): string
  delete(key: string): void
  getRef(key: string): { key: string; ref: string; exists: boolean }
}

export class SecretStore implements SecretStoreAdapter {
  private secrets: Map<string, string> = new Map()

  constructor() {
    this.ensureDir()
    this.load()
  }

  private ensureDir() {
    if (!fs.existsSync(APP_DIR)) {
      fs.mkdirSync(APP_DIR, { recursive: true })
    }
  }

  private load() {
    if (fs.existsSync(STORE_PATH)) {
      try {
        const data = fs.readFileSync(STORE_PATH, 'utf8')
        const encryptedJson = JSON.parse(data)
        for (const [key, encrypted] of Object.entries(encryptedJson)) {
          this.secrets.set(key, this.decrypt(encrypted as string))
        }
      } catch (err) {
        console.error('Failed to load secrets:', err)
      }
    }
  }

  private save() {
    const encryptedJson: Record<string, string> = {}
    for (const [key, value] of this.secrets.entries()) {
      encryptedJson[key] = this.encrypt(value)
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(encryptedJson, null, 2))
  }

  private encrypt(text: string): string {
    const iv = randomBytes(16)
    const cipher = createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv)
    let encrypted = cipher.update(text, 'utf8', 'hex')
    encrypted += cipher.final('hex')
    return `${iv.toString('hex')}:${encrypted}`
  }

  private decrypt(encryptedText: string): string {
    const [ivHex, data] = encryptedText.split(':')
    const iv = Buffer.from(ivHex, 'hex')
    const decipher = createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv)
    let decrypted = decipher.update(data, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  }

  private toRef(key: string): string {
    const digest = createHash('sha256').update(key).digest('hex').slice(0, 16)
    return `secret://${digest}`
  }

  set(key: string, value: string): string {
    this.secrets.set(key, value)
    this.save()
    return this.toRef(key)
  }

  delete(key: string): void {
    this.secrets.delete(key)
    this.save()
  }

  getRef(key: string): { key: string; ref: string; exists: boolean } {
    return {
      key,
      ref: this.toRef(key),
      exists: this.secrets.has(key)
    }
  }
}
