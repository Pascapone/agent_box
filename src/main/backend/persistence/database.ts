import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const MIGRATIONS: ReadonlyArray<{ id: string; sql: string }> = [
  {
    id: '0001_init.sql',
    sql: `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  base_image TEXT NOT NULL,
  status TEXT NOT NULL,
  container_name TEXT NOT NULL,
  volume_name TEXT NOT NULL,
  mcp_tools_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_started_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  context_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  level TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  context_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mcp_tools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  command TEXT NOT NULL,
  args_json TEXT NOT NULL,
  status TEXT NOT NULL,
  quota TEXT,
  secret_ref TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`
  },
  {
    id: '0002_workspace_ports.sql',
    sql: `
CREATE TABLE IF NOT EXISTS workspace_ports (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  host_port INTEGER NOT NULL,
  container_port INTEGER NOT NULL,
  protocol TEXT NOT NULL DEFAULT 'tcp',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CHECK (protocol IN ('tcp', 'udp')),
  UNIQUE (host_port, protocol)
);
`
  },
  {
    id: '0003_workspace_layout.sql',
    sql: `
ALTER TABLE workspaces ADD COLUMN layout_preset_json TEXT;
`
  },
  {
    id: '0004_layout_presets.sql',
    sql: `
CREATE TABLE IF NOT EXISTS layout_presets (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slots_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  UNIQUE (workspace_id, name)
);
`
  },
  {
    id: '0005_workspace_managed_windows.sql',
    sql: `
CREATE TABLE IF NOT EXISTS workspace_managed_windows (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  runtime_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  pid INTEGER,
  hwnd TEXT,
  started_by TEXT NOT NULL,
  tracked_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'active',
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CHECK (kind IN ('vscode', 'shell')),
  CHECK (started_by IN ('connect', 'connectShell')),
  CHECK (state IN ('active', 'closed', 'stale')),
  UNIQUE (workspace_id, runtime_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_managed_windows_workspace_state
  ON workspace_managed_windows (workspace_id, state);

CREATE INDEX IF NOT EXISTS idx_workspace_managed_windows_workspace_hwnd
  ON workspace_managed_windows (workspace_id, hwnd);
`
  },
  {
    id: '0006_github_repo_access.sql',
    sql: `
CREATE TABLE IF NOT EXISTS github_connections (
  provider TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  app_slug TEXT,
  app_name TEXT,
  api_base_url TEXT NOT NULL DEFAULT 'https://api.github.com',
  private_key_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS github_installations (
  installation_id INTEGER PRIMARY KEY,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL,
  repository_selection TEXT NOT NULL,
  permissions_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (repository_selection IN ('all', 'selected')),
  CHECK (account_type IN ('User', 'Organization', 'Unknown'))
);

CREATE TABLE IF NOT EXISTS workspace_repo_bindings (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  installation_id INTEGER NOT NULL,
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  access_mode TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (installation_id) REFERENCES github_installations(installation_id) ON DELETE CASCADE,
  CHECK (access_mode IN ('read', 'write')),
  UNIQUE (workspace_id, owner, repo)
);

CREATE INDEX IF NOT EXISTS idx_workspace_repo_bindings_workspace
  ON workspace_repo_bindings (workspace_id);
`
  },
  {
    id: '0007_github_oauth.sql',
    sql: `
CREATE TABLE IF NOT EXISTS github_oauth_connections (
  provider TEXT PRIMARY KEY,
  access_token_ref TEXT NOT NULL,
  token_type TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at TEXT,
  login TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_repo_bindings_v2 (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  installation_id INTEGER,
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  access_mode TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (installation_id) REFERENCES github_installations(installation_id) ON DELETE CASCADE,
  CHECK (access_mode IN ('read', 'write')),
  UNIQUE (workspace_id, owner, repo)
);

INSERT INTO workspace_repo_bindings_v2
  (id, workspace_id, installation_id, owner, repo, access_mode, created_at, updated_at)
SELECT
  id, workspace_id, installation_id, owner, repo, access_mode, created_at, updated_at
FROM workspace_repo_bindings;

DROP TABLE workspace_repo_bindings;

ALTER TABLE workspace_repo_bindings_v2 RENAME TO workspace_repo_bindings;

CREATE INDEX IF NOT EXISTS idx_workspace_repo_bindings_workspace
  ON workspace_repo_bindings (workspace_id);
`
  },
  {
    id: '0008_github_app_fine_grained.sql',
    sql: `
ALTER TABLE github_oauth_connections ADD COLUMN github_user_id INTEGER;

CREATE TABLE IF NOT EXISTS github_installations_cache (
  installation_id INTEGER PRIMARY KEY,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL,
  repository_selection TEXT NOT NULL,
  permissions_json TEXT NOT NULL,
  synced_at TEXT NOT NULL,
  CHECK (repository_selection IN ('all', 'selected')),
  CHECK (account_type IN ('User', 'Organization', 'Unknown'))
);

INSERT OR IGNORE INTO github_installations_cache
  (installation_id, account_login, account_type, repository_selection, permissions_json, synced_at)
SELECT
  installation_id,
  account_login,
  account_type,
  repository_selection,
  permissions_json,
  COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)
FROM github_installations;

ALTER TABLE workspace_repo_bindings ADD COLUMN repository_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_github_installations_cache_login
  ON github_installations_cache (account_login);

CREATE INDEX IF NOT EXISTS idx_workspace_repo_bindings_workspace_installation
  ON workspace_repo_bindings (workspace_id, installation_id);
`
  }
]

export function createDatabase(databasePath: string): DatabaseSync {
  mkdirSync(dirname(databasePath), { recursive: true })
  const database = new DatabaseSync(databasePath)
  database.exec('PRAGMA journal_mode = WAL;')
  database.exec('PRAGMA foreign_keys = ON;')
  return database
}

function tableExists(database: DatabaseSync, tableName: string): boolean {
  const row = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined
  return Boolean(row?.name)
}

function columnExists(database: DatabaseSync, tableName: string, columnName: string): boolean {
  if (!tableExists(database, tableName)) {
    return false
  }
  const rows = database.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name?: string }>
  return rows.some((row) => row.name === columnName)
}

function applyMigration0008GithubAppFineGrained(database: DatabaseSync): void {
  if (tableExists(database, 'github_oauth_connections') && !columnExists(database, 'github_oauth_connections', 'github_user_id')) {
    database.exec('ALTER TABLE github_oauth_connections ADD COLUMN github_user_id INTEGER;')
  }

  database.exec(`
CREATE TABLE IF NOT EXISTS github_installations_cache (
  installation_id INTEGER PRIMARY KEY,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL,
  repository_selection TEXT NOT NULL,
  permissions_json TEXT NOT NULL,
  synced_at TEXT NOT NULL,
  CHECK (repository_selection IN ('all', 'selected')),
  CHECK (account_type IN ('User', 'Organization', 'Unknown'))
);
  `)

  if (tableExists(database, 'github_installations')) {
    database.exec(`
INSERT OR IGNORE INTO github_installations_cache
  (installation_id, account_login, account_type, repository_selection, permissions_json, synced_at)
SELECT
  installation_id,
  account_login,
  account_type,
  repository_selection,
  permissions_json,
  COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)
FROM github_installations;
    `)
  }

  if (tableExists(database, 'workspace_repo_bindings') && !columnExists(database, 'workspace_repo_bindings', 'repository_id')) {
    database.exec('ALTER TABLE workspace_repo_bindings ADD COLUMN repository_id INTEGER;')
  }

  database.exec(`
CREATE INDEX IF NOT EXISTS idx_github_installations_cache_login
  ON github_installations_cache (account_login);

CREATE INDEX IF NOT EXISTS idx_workspace_repo_bindings_workspace_installation
  ON workspace_repo_bindings (workspace_id, installation_id);
  `)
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

  for (const migration of MIGRATIONS) {
    if (hasMigration.get(migration.id)) {
      continue
    }

    if (migration.id === '0008_github_app_fine_grained.sql') {
      applyMigration0008GithubAppFineGrained(database)
    } else {
      database.exec(migration.sql)
    }
    markMigration.run(migration.id, new Date().toISOString())
  }
}
