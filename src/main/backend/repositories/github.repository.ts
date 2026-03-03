import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { GitAccessMode } from '../../../shared/contracts'
import type {
  GitHubConnectionRecord,
  GitHubInstallationRecord,
  GitHubOAuthConnectionRecord,
  WorkspaceRepoBindingRecord
} from './types'

interface GitHubConnectionUpsertInput {
  appId: string
  appSlug?: string | null
  appName?: string | null
  apiBaseUrl: string
  privateKeyRef: string
}

interface GitHubInstallationUpsertInput {
  installationId: number
  accountLogin: string
  accountType: 'User' | 'Organization' | 'Unknown'
  repositorySelection: 'all' | 'selected'
  permissionsJson: string
}

interface WorkspaceRepoBindingUpsertInput {
  workspaceId: string
  installationId: number
  repositoryId?: number | null
  owner: string
  repo: string
  accessMode: GitAccessMode
}

interface GitHubOAuthConnectionUpsertInput {
  accessTokenRef: string
  githubUserId?: number | null
  tokenType: string
  scope: string
  expiresAt?: string | null
  login?: string | null
}

export class GitHubRepository {
  constructor(private readonly db: DatabaseSync) {}

  getOAuthConnection(): GitHubOAuthConnectionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM github_oauth_connections WHERE provider = ? LIMIT 1')
      .get('github') as Record<string, unknown> | undefined
    return row ? this.mapOAuthConnection(row) : null
  }

  upsertOAuthConnection(input: GitHubOAuthConnectionUpsertInput): GitHubOAuthConnectionRecord {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO github_oauth_connections
         (provider, access_token_ref, github_user_id, token_type, scope, expires_at, login, created_at, updated_at)
         VALUES ('github', ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
           access_token_ref = excluded.access_token_ref,
           github_user_id = excluded.github_user_id,
           token_type = excluded.token_type,
           scope = excluded.scope,
           expires_at = excluded.expires_at,
           login = excluded.login,
           updated_at = excluded.updated_at`
      )
      .run(
        input.accessTokenRef,
        input.githubUserId ?? null,
        input.tokenType,
        input.scope,
        input.expiresAt ?? null,
        input.login ?? null,
        now,
        now
      )
    return this.getOAuthConnection() as GitHubOAuthConnectionRecord
  }

  getConnection(): GitHubConnectionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM github_connections WHERE provider = ? LIMIT 1')
      .get('github') as Record<string, unknown> | undefined
    return row ? this.mapConnection(row) : null
  }

  upsertConnection(input: GitHubConnectionUpsertInput): GitHubConnectionRecord {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO github_connections
         (provider, app_id, app_slug, app_name, api_base_url, private_key_ref, created_at, updated_at)
         VALUES ('github', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
           app_id = excluded.app_id,
           app_slug = excluded.app_slug,
           app_name = excluded.app_name,
           api_base_url = excluded.api_base_url,
           private_key_ref = excluded.private_key_ref,
           updated_at = excluded.updated_at`
      )
      .run(
        input.appId,
        input.appSlug ?? null,
        input.appName ?? null,
        input.apiBaseUrl,
        input.privateKeyRef,
        now,
        now
      )

    return this.getConnection() as GitHubConnectionRecord
  }

  replaceInstallations(installations: GitHubInstallationUpsertInput[]): void {
    const now = new Date().toISOString()
    const statement = this.db.prepare(
      `INSERT INTO github_installations_cache
       (installation_id, account_login, account_type, repository_selection, permissions_json, synced_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(installation_id) DO UPDATE SET
         account_login = excluded.account_login,
         account_type = excluded.account_type,
         repository_selection = excluded.repository_selection,
         permissions_json = excluded.permissions_json,
         synced_at = excluded.synced_at`
    )

    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM github_installations_cache').run()
      for (const installation of installations) {
        statement.run(
          installation.installationId,
          installation.accountLogin,
          installation.accountType,
          installation.repositorySelection,
          installation.permissionsJson,
          now
        )
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  listInstallations(): GitHubInstallationRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM github_installations_cache ORDER BY account_login ASC, installation_id ASC')
      .all() as Record<string, unknown>[]
    return rows.map((row) => this.mapInstallation(row))
  }

  getInstallationById(installationId: number): GitHubInstallationRecord | null {
    const row = this.db
      .prepare('SELECT * FROM github_installations_cache WHERE installation_id = ?')
      .get(installationId) as Record<string, unknown> | undefined
    return row ? this.mapInstallation(row) : null
  }

  upsertWorkspaceRepoBinding(input: WorkspaceRepoBindingUpsertInput): WorkspaceRepoBindingRecord {
    const now = new Date().toISOString()
    const normalizedOwner = input.owner.trim()
    const normalizedRepo = input.repo.trim()
    const existing = this.db
      .prepare('SELECT id FROM workspace_repo_bindings WHERE workspace_id = ? AND owner = ? AND repo = ?')
      .get(input.workspaceId, normalizedOwner, normalizedRepo) as { id: string } | undefined

    if (existing) {
      this.db
        .prepare(
          `UPDATE workspace_repo_bindings
           SET installation_id = ?, repository_id = ?, access_mode = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(input.installationId, input.repositoryId ?? null, input.accessMode, now, existing.id)
      return this.getWorkspaceRepoBinding(existing.id) as WorkspaceRepoBindingRecord
    }

    const id = randomUUID()
    this.db
      .prepare(
        `INSERT INTO workspace_repo_bindings
         (id, workspace_id, installation_id, repository_id, owner, repo, access_mode, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.workspaceId,
        input.installationId,
        input.repositoryId ?? null,
        normalizedOwner,
        normalizedRepo,
        input.accessMode,
        now,
        now
      )

    return this.getWorkspaceRepoBinding(id) as WorkspaceRepoBindingRecord
  }

  listWorkspaceRepoBindings(workspaceId: string): WorkspaceRepoBindingRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM workspace_repo_bindings WHERE workspace_id = ? ORDER BY owner ASC, repo ASC')
      .all(workspaceId) as Record<string, unknown>[]
    return rows.map((row) => this.mapBinding(row))
  }

  getWorkspaceRepoBindingByRepo(workspaceId: string, owner: string, repo: string): WorkspaceRepoBindingRecord | null {
    const row = this.db
      .prepare('SELECT * FROM workspace_repo_bindings WHERE workspace_id = ? AND owner = ? AND repo = ?')
      .get(workspaceId, owner.trim(), repo.trim()) as Record<string, unknown> | undefined
    return row ? this.mapBinding(row) : null
  }

  deleteWorkspaceRepoBinding(workspaceId: string, owner: string, repo: string): boolean {
    const result = this.db
      .prepare('DELETE FROM workspace_repo_bindings WHERE workspace_id = ? AND owner = ? AND repo = ?')
      .run(workspaceId, owner.trim(), repo.trim())
    return Number(result.changes ?? 0) > 0
  }

  private getWorkspaceRepoBinding(id: string): WorkspaceRepoBindingRecord | null {
    const row = this.db
      .prepare('SELECT * FROM workspace_repo_bindings WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined
    return row ? this.mapBinding(row) : null
  }

  private mapConnection(row: Record<string, unknown>): GitHubConnectionRecord {
    return {
      provider: 'github',
      appId: String(row.app_id),
      appSlug: row.app_slug ? String(row.app_slug) : null,
      appName: row.app_name ? String(row.app_name) : null,
      apiBaseUrl: String(row.api_base_url),
      privateKeyRef: String(row.private_key_ref),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }

  private mapInstallation(row: Record<string, unknown>): GitHubInstallationRecord {
    const accountTypeRaw = String(row.account_type)
    const accountType: GitHubInstallationRecord['accountType'] =
      accountTypeRaw === 'User' || accountTypeRaw === 'Organization' ? accountTypeRaw : 'Unknown'
    const repoSelectionRaw = String(row.repository_selection)
    const repositorySelection: GitHubInstallationRecord['repositorySelection'] =
      repoSelectionRaw === 'all' || repoSelectionRaw === 'selected' ? repoSelectionRaw : 'selected'

    return {
      installationId: Number(row.installation_id),
      accountLogin: String(row.account_login),
      accountType,
      repositorySelection,
      permissionsJson: String(row.permissions_json),
      createdAt: row.synced_at ? String(row.synced_at) : new Date(0).toISOString(),
      updatedAt: row.synced_at ? String(row.synced_at) : new Date(0).toISOString()
    }
  }

  private mapBinding(row: Record<string, unknown>): WorkspaceRepoBindingRecord {
    const accessModeRaw = String(row.access_mode)
    const accessMode: WorkspaceRepoBindingRecord['accessMode'] = accessModeRaw === 'write' ? 'write' : 'read'

    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      installationId: Number(row.installation_id),
      owner: String(row.owner),
      repo: String(row.repo),
      accessMode,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }

  private mapOAuthConnection(row: Record<string, unknown>): GitHubOAuthConnectionRecord {
    return {
      provider: 'github',
      accessTokenRef: String(row.access_token_ref),
      githubUserId: row.github_user_id === null || row.github_user_id === undefined
        ? null
        : Number(row.github_user_id),
      tokenType: String(row.token_type),
      scope: String(row.scope),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      login: row.login ? String(row.login) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }
}
