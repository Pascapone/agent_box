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
