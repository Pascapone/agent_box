import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const MIGRATIONS_DIR = join(process.cwd(), 'src', 'main', 'backend', 'persistence', 'migrations')

function loadMigrationSql(id: string): string {
  return readFileSync(join(MIGRATIONS_DIR, id), 'utf8')
}

function listMigrationIds(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((fileName) => fileName.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b))
}

export function createDatabase(databasePath: string): DatabaseSync {
  mkdirSync(dirname(databasePath), { recursive: true })
  const database = new DatabaseSync(databasePath)
  database.exec('PRAGMA journal_mode = WAL;')
  database.exec('PRAGMA foreign_keys = ON;')
  return database
}

export function runMigrations(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)

  const hasMigration = database.prepare('SELECT id FROM schema_migrations WHERE id = ?')
  const markMigration = database.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)')

  for (const migrationId of listMigrationIds()) {
    if (hasMigration.get(migrationId)) {
      continue
    }

    database.exec(loadMigrationSql(migrationId))
    markMigration.run(migrationId, new Date().toISOString())
  }
}
