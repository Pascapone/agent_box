import { createSign } from 'node:crypto'
import type {
  GitAccessMode,
  GitHubInstallationSummary,
  GitHubOAuthConnectionStatus,
  GitHubOAuthPollResult,
  GitHubOAuthStartResult,
  GitHubRepoSummary,
  GitHubRepoToken,
  GitHubRepoTokenInput,
  WorkspaceRepoBinding,
  WorkspaceRepoBindingDeleteInput,
  WorkspaceRepoBindingUpsertInput
} from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import type { SecretStore } from '../adapters/secret-store'
import type { GitHubRepository } from '../repositories/github.repository'
import type { WorkspaceRepository } from '../repositories/workspace.repository'

interface GitHubDeviceCodeResponse {
  device_code: string
  user_code: string
  verification_uri: string
  expires_in: number
  interval: number
}

interface GitHubDeviceTokenResponse {
  access_token?: string
  token_type?: string
  scope?: string
  error?: string
  error_description?: string
}

interface GitHubUserResponse {
  id?: number
  login?: string
}

interface GitHubUserInstallationsResponse {
  installations?: GitHubInstallationResponse[]
}

interface GitHubInstallationResponse {
  id: number
  account?: {
    login?: string
    type?: string
  }
  repository_selection?: string
  permissions?: Record<string, string>
}

interface GitHubInstallationRepositoriesResponse {
  repositories?: GitHubRepositoryResponse[]
}

interface GitHubRepositoryResponse {
  id: number
  name: string
  full_name: string
  private: boolean
  default_branch?: string
  owner?: {
    login?: string
  }
}

interface GitHubInstallationAccessTokenResponse {
  token?: string
  expires_at?: string
}

interface OAuthSession {
  interval: number
  expiresAtMs: number
}

const GITHUB_API_BASE = 'https://api.github.com'
const GITHUB_OAUTH_BASE = 'https://github.com'

export class GitHubModule {
  private readonly oauthSessions = new Map<string, OAuthSession>()

  constructor(
    private readonly repository: GitHubRepository,
    private readonly workspaceRepository: WorkspaceRepository,
    private readonly secrets: SecretStore
  ) {}

  async oauthStart(): Promise<GitHubOAuthStartResult> {
    const data = await this.requestForm<GitHubDeviceCodeResponse>(`${GITHUB_OAUTH_BASE}/login/device/code`, {
      client_id: this.oauthClientId(),
      scope: this.oauthScope()
    })

    this.oauthSessions.set(data.device_code, {
      interval: Number(data.interval) > 0 ? Number(data.interval) : 5,
      expiresAtMs: Date.now() + Math.max(1, Number(data.expires_in)) * 1000
    })

    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      expiresIn: data.expires_in,
      interval: data.interval
    }
  }

  async oauthPoll(deviceCode: string): Promise<GitHubOAuthPollResult> {
    const normalized = deviceCode.trim()
    if (!normalized) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Field "deviceCode" is required.'
      })
    }

    const session = this.oauthSessions.get(normalized)
    if (session && Date.now() > session.expiresAtMs) {
      this.oauthSessions.delete(normalized)
      return { status: 'expired' }
    }

    const payload: Record<string, string> = {
      client_id: this.oauthClientId(),
      device_code: normalized,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
    }
    const clientSecret = process.env.AIB_GITHUB_OAUTH_CLIENT_SECRET?.trim()
    if (clientSecret) {
      payload.client_secret = clientSecret
    }

    const response = await this.requestForm<GitHubDeviceTokenResponse>(
      `${GITHUB_OAUTH_BASE}/login/oauth/access_token`,
      payload
    )

    if (response.error) {
      if (response.error === 'authorization_pending') {
        return { status: 'pending' }
      }
      if (response.error === 'slow_down') {
        if (session) {
          session.interval += 5
          this.oauthSessions.set(normalized, session)
        }
        return { status: 'pending' }
      }
      if (response.error === 'expired_token') {
        this.oauthSessions.delete(normalized)
        return { status: 'expired' }
      }
      if (response.error === 'access_denied') {
        this.oauthSessions.delete(normalized)
        return { status: 'denied' }
      }
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'GitHub OAuth authorization failed.',
        technicalDetail: response.error_description ?? response.error
      })
    }

    const accessToken = response.access_token?.trim()
    if (!accessToken) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'GitHub OAuth response did not contain an access token.'
      })
    }

    const user = await this.requestJson<GitHubUserResponse>(`${GITHUB_API_BASE}/user`, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    })

    const tokenRef = this.secrets.set('github:oauth:access-token', accessToken)
    this.repository.upsertOAuthConnection({
      accessTokenRef: tokenRef,
      githubUserId: user.id ?? null,
      tokenType: response.token_type ?? 'bearer',
      scope: response.scope ?? this.oauthScope(),
      expiresAt: null,
      login: user.login ?? null
    })
    await this.syncInstallationsFromGitHub(accessToken)
    this.oauthSessions.delete(normalized)

    return { status: 'authorized', connected: true }
  }

  oauthCancel(deviceCode: string): { canceled: boolean } {
    return { canceled: this.oauthSessions.delete(deviceCode.trim()) }
  }

  connectionStatus(): GitHubOAuthConnectionStatus {
    const connection = this.repository.getOAuthConnection()
    if (!connection) {
      return { connected: false }
    }
    return {
      connected: true,
      authMode: 'github_app_oauth',
      login: connection.login ?? undefined,
      installationsCount: this.repository.listInstallations().length,
      scope: connection.scope,
      tokenType: connection.tokenType,
      expiresAt: connection.expiresAt ?? undefined
    }
  }

  async listInstallations(): Promise<GitHubInstallationSummary[]> {
    const token = this.requireOAuthAccessToken()
    await this.syncInstallationsFromGitHub(token)
    return this.repository.listInstallations().map((installation) => ({
      installationId: installation.installationId,
      accountLogin: installation.accountLogin,
      repositorySelection: installation.repositorySelection
    }))
  }

  async syncInstallations(): Promise<{ synced: boolean; installationsCount: number }> {
    const token = this.requireOAuthAccessToken()
    const count = await this.syncInstallationsFromGitHub(token)
    return { synced: true, installationsCount: count }
  }

  async listRepos(): Promise<GitHubRepoSummary[]> {
    const token = this.requireOAuthAccessToken()
    const installations = await this.fetchUserInstallations(token)
    if (installations.length === 0) {
      return []
    }

    this.repository.replaceInstallations(installations.map((installation) => ({
      installationId: installation.id,
      accountLogin: installation.account?.login ?? `installation-${installation.id}`,
      accountType: this.normalizeAccountType(installation.account?.type),
      repositorySelection: this.normalizeRepositorySelection(installation.repository_selection),
      permissionsJson: JSON.stringify(installation.permissions ?? {})
    })))

    const repos: GitHubRepoSummary[] = []
    for (const installation of installations) {
      const installationToken = await this.createInstallationToken(installation.id, {
        permissions: { contents: 'read' }
      })
      const response = await this.requestJson<GitHubInstallationRepositoriesResponse>(
        `${GITHUB_API_BASE}/installation/repositories`,
        {
          headers: {
            Authorization: `Bearer ${installationToken.token}`
          }
        }
      )

      for (const repo of response.repositories ?? []) {
        repos.push({
          installationId: installation.id,
          repositoryId: repo.id,
          owner: repo.owner?.login ?? repo.full_name.split('/')[0] ?? '',
          name: repo.name,
          fullName: repo.full_name,
          private: repo.private,
          defaultBranch: repo.default_branch ?? 'main'
        })
      }
    }

    return repos.sort((a, b) => {
      const byName = a.fullName.localeCompare(b.fullName)
      if (byName !== 0) {
        return byName
      }
      return a.installationId - b.installationId
    })
  }

  async bindWorkspaceRepo(input: WorkspaceRepoBindingUpsertInput): Promise<WorkspaceRepoBinding> {
    this.requireWorkspace(input.workspaceId)
    const accessMode = this.requireAccessMode(input.accessMode)
    if (!Number.isInteger(input.installationId) || input.installationId <= 0) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Field "installationId" must be a positive integer.'
      })
    }

    const repos = await this.listRepos()
    const found = repos.find(
      (repo) => repo.installationId === input.installationId
        && repo.owner.toLowerCase() === input.owner.trim().toLowerCase()
        && repo.name.toLowerCase() === input.repo.trim().toLowerCase()
    )
    if (!found) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Repository ${input.owner}/${input.repo} is not available in installation ${input.installationId}.`
      })
    }

    const saved = this.repository.upsertWorkspaceRepoBinding({
      workspaceId: input.workspaceId,
      installationId: found.installationId,
      repositoryId: found.repositoryId,
      owner: found.owner,
      repo: found.name,
      accessMode
    })
    return this.mapBinding(saved)
  }

  listWorkspaceRepos(workspaceId: string): WorkspaceRepoBinding[] {
    this.requireWorkspace(workspaceId)
    return this.repository.listWorkspaceRepoBindings(workspaceId).map((row) => this.mapBinding(row))
  }

  unbindWorkspaceRepo(input: WorkspaceRepoBindingDeleteInput): { removed: boolean } {
    this.requireWorkspace(input.workspaceId)
    return {
      removed: this.repository.deleteWorkspaceRepoBinding(input.workspaceId, input.owner, input.repo)
    }
  }

  async tokenForRepo(input: GitHubRepoTokenInput): Promise<GitHubRepoToken> {
    const binding = this.repository.getWorkspaceRepoBindingByRepo(input.workspaceId, input.owner, input.repo)
    if (!binding) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `No binding found for ${input.owner}/${input.repo} in workspace ${input.workspaceId}.`
      })
    }

    if (!Number.isInteger(binding.installationId) || binding.installationId <= 0) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Binding ${binding.owner}/${binding.repo} is legacy and must be rebound with an installation.`
      })
    }

    const installation = this.repository.getInstallationById(binding.installationId)
    if (!installation) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Installation ${binding.installationId} is not available. Sync installations and rebind the repository.`
      })
    }

    const accessToken = await this.createInstallationToken(binding.installationId, {
      repositories: [binding.repo],
      permissions: {
        contents: binding.accessMode
      }
    })

    return {
      owner: binding.owner,
      repo: binding.repo,
      accessMode: binding.accessMode,
      token: accessToken.token,
      expiresAt: accessToken.expiresAt
    }
  }

  private requireWorkspace(workspaceId: string): void {
    const workspace = this.workspaceRepository.getById(workspaceId)
    if (!workspace) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Workspace ${workspaceId} not found.`
      })
    }
  }

  private requireAccessMode(accessMode: GitAccessMode): GitAccessMode {
    if (accessMode !== 'read' && accessMode !== 'write') {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Access mode must be read or write.'
      })
    }
    return accessMode
  }

  private requireOAuthAccessToken(): string {
    const connection = this.repository.getOAuthConnection()
    if (!connection) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'GitHub is not connected yet. Run login first.'
      })
    }
    const token = this.secrets.get(connection.accessTokenRef)
    if (!token) {
      throw new AppError({
        category: 'PersistenceError',
        userMessage: 'GitHub OAuth token is missing in secret storage.'
      })
    }
    return token
  }

  private oauthClientId(): string {
    const value = process.env.AIB_GITHUB_OAUTH_CLIENT_ID?.trim()
    if (!value) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'GitHub OAuth client is not configured.',
        technicalDetail: 'Set AIB_GITHUB_OAUTH_CLIENT_ID.'
      })
    }
    return value
  }

  private oauthScope(): string {
    return process.env.AIB_GITHUB_OAUTH_SCOPE?.trim() || 'read:user'
  }

  private appId(): string {
    const value = process.env.AIB_GITHUB_APP_ID?.trim()
    if (!value) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'GitHub App ID is not configured.',
        technicalDetail: 'Set AIB_GITHUB_APP_ID.'
      })
    }
    return value
  }

  private appPrivateKeyPem(): string {
    const value = process.env.AIB_GITHUB_APP_PRIVATE_KEY_PEM?.trim()
    if (!value) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'GitHub App private key is not configured.',
        technicalDetail: 'Set AIB_GITHUB_APP_PRIVATE_KEY_PEM.'
      })
    }
    return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value
  }

  private createAppJwt(): string {
    const nowSeconds = Math.floor(Date.now() / 1000)
    const payload = {
      iat: nowSeconds - 60,
      exp: nowSeconds + 9 * 60,
      iss: this.appId()
    }

    const encodedHeader = this.base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const encodedPayload = this.base64UrlEncode(JSON.stringify(payload))
    const unsignedToken = `${encodedHeader}.${encodedPayload}`
    const signer = createSign('RSA-SHA256')
    signer.update(unsignedToken)
    signer.end()
    const signature = signer.sign(this.appPrivateKeyPem(), 'base64url')
    return `${unsignedToken}.${signature}`
  }

  private base64UrlEncode(value: string): string {
    return Buffer.from(value, 'utf8').toString('base64url')
  }

  private async createInstallationToken(
    installationId: number,
    body: {
      repositories?: string[]
      permissions?: {
        contents?: 'read' | 'write'
      }
    }
  ): Promise<{ token: string; expiresAt: string }> {
    const response = await this.requestJson<GitHubInstallationAccessTokenResponse>(
      `${GITHUB_API_BASE}/app/installations/${installationId}/access_tokens`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.createAppJwt()}`
        },
        body: JSON.stringify(body)
      }
    )

    const token = response.token?.trim()
    if (!token || !response.expires_at) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `GitHub did not return an installation token for installation ${installationId}.`
      })
    }

    return {
      token,
      expiresAt: response.expires_at
    }
  }

  private async syncInstallationsFromGitHub(oauthToken: string): Promise<number> {
    const installations = await this.fetchUserInstallations(oauthToken)
    this.repository.replaceInstallations(installations.map((installation) => ({
      installationId: installation.id,
      accountLogin: installation.account?.login ?? `installation-${installation.id}`,
      accountType: this.normalizeAccountType(installation.account?.type),
      repositorySelection: this.normalizeRepositorySelection(installation.repository_selection),
      permissionsJson: JSON.stringify(installation.permissions ?? {})
    })))
    return installations.length
  }

  private async fetchUserInstallations(oauthToken: string): Promise<GitHubInstallationResponse[]> {
    const response = await this.requestJson<GitHubUserInstallationsResponse>(`${GITHUB_API_BASE}/user/installations`, {
      headers: {
        Authorization: `Bearer ${oauthToken}`
      }
    })
    return response.installations ?? []
  }

  private normalizeAccountType(value: string | undefined): 'User' | 'Organization' | 'Unknown' {
    if (value === 'User' || value === 'Organization') {
      return value
    }
    return 'Unknown'
  }

  private normalizeRepositorySelection(value: string | undefined): 'all' | 'selected' {
    return value === 'all' ? 'all' : 'selected'
  }

  private async requestForm<T>(url: string, data: Record<string, string>): Promise<T> {
    const body = new URLSearchParams(data).toString()
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'agent-in-a-box'
      },
      body
    })

    if (!response.ok) {
      const text = await response.text()
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `GitHub API request failed (${response.status}).`,
        technicalDetail: text.slice(0, 400)
      })
    }

    return await response.json() as T
  }

  private async requestJson<T>(
    url: string,
    options?: {
      headers?: Record<string, string>
      method?: 'GET' | 'POST'
      body?: string
    }
  ): Promise<T> {
    const response = await fetch(url, {
      method: options?.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'agent-in-a-box',
        ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
        ...options?.headers
      },
      body: options?.body
    })

    if (!response.ok) {
      const text = await response.text()
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `GitHub API request failed (${response.status}).`,
        technicalDetail: text.slice(0, 400)
      })
    }

    return await response.json() as T
  }

  private mapBinding(row: {
    id: string
    workspaceId: string
    installationId: number
    owner: string
    repo: string
    accessMode: GitAccessMode
    createdAt: string
    updatedAt: string
  }): WorkspaceRepoBinding {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      installationId: row.installationId,
      owner: row.owner,
      repo: row.repo,
      accessMode: row.accessMode,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }
  }
}
