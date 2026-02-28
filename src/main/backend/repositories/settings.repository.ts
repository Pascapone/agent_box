import type { DatabaseSync } from 'node:sqlite'
import type { Settings, SettingsUpdateInput } from '../../../shared/contracts'

const SETTINGS_DEFAULTS: Settings = {
  dockerStatus: 'unhealthy',
  vscodePath: null,
  vscodeAutoDetect: true,
  defaultBaseImage: 'ubuntu:22.04',
  defaultWorkspacePath: 'C:\\agent-workspaces'
}

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  ensureDefaults(): void {
    for (const [key, value] of Object.entries(SETTINGS_DEFAULTS)) {
      this.db
        .prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
        .run(key, JSON.stringify(value))
    }
  }

  getSettings(): Settings {
    this.ensureDefaults()
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>
    const map = new Map(rows.map((item) => [item.key, JSON.parse(item.value)]))

    return {
      dockerStatus: (map.get('dockerStatus') as Settings['dockerStatus']) ?? 'unhealthy',
      vscodePath: (map.get('vscodePath') as string | null) ?? null,
      vscodeAutoDetect: (map.get('vscodeAutoDetect') as boolean) ?? true,
      defaultBaseImage: (map.get('defaultBaseImage') as string) ?? SETTINGS_DEFAULTS.defaultBaseImage,
      defaultWorkspacePath: (map.get('defaultWorkspacePath') as string) ?? SETTINGS_DEFAULTS.defaultWorkspacePath
    }
  }

  update(partial: SettingsUpdateInput & Partial<Pick<Settings, 'dockerStatus'>>): Settings {
    this.ensureDefaults()
    for (const [key, value] of Object.entries(partial)) {
      if (value !== undefined) {
        this.db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(JSON.stringify(value), key)
      }
    }

    return this.getSettings()
  }
}
