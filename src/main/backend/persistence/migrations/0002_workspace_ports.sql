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
