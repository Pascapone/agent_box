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
