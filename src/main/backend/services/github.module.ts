import { createSign } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import type {
  GitAccessMode,
  GitHubInstallStartResult,
  GitHubInstallationSummary,
  GitHubOverlordPublishInput,
  GitHubOverlordPublishResult,
  GitHubOverlordPublishStatus,
  GitHubOAuthConnectionStatus,
  GitHubOAuthPollResult,
  GitHubOAuthStartResult,
  GitHubPullRequestSummary,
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

interface GitHubAppInfoResponse {
  slug?: string
  name?: string
}

interface GitHubRepoInstallationResponse {
  id?: number
}

interface GitHubCreatePullRequestResponse {
  number?: number
  html_url?: string
  state?: string
  title?: string
  base?: {
    ref?: string
  }
  head?: {
    ref?: string
  }
}

interface OAuthSession {
  interval: number
  expiresAtMs: number
}

const GITHUB_API_BASE = 'https://api.github.com'
const GITHUB_OAUTH_BASE = 'https://github.com'

export class GitHubModule {
  private readonly oauthSessions = new Map<string, OAuthSession>()
  private readonly publishStatusByKey = new Map<string, GitHubOverlordPublishStatus>()

  constructor(
    private readonly repository: GitHubRepository,
    private readonly workspaceRepository: WorkspaceRepository,
    private readonly secrets: SecretStore
  ) {}

  async installStart(): Promise<GitHubInstallStartResult> {
    const explicitUrl = process.env.AIB_GITHUB_APP_INSTALL_URL?.trim()
    if (explicitUrl) {
      return { installUrl: explicitUrl }
    }

    const appInfo = await this.fetchAppInfo()
    const appSlug = process.env.AIB_GITHUB_APP_SLUG?.trim() || appInfo.slug?.trim()
    if (!appSlug) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'GitHub App install URL is not configured.',
        technicalDetail: 'Set AIB_GITHUB_APP_INSTALL_URL or AIB_GITHUB_APP_SLUG.'
      })
    }

    return {
      installUrl: `https://github.com/apps/${appSlug}/installations/new`,
      appSlug,
      appName: appInfo.name?.trim() || undefined
    }
  }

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
    await this.syncInstallationsFromGitHub()
    this.oauthSessions.delete(normalized)

    return { status: 'authorized', connected: true }
  }

  oauthCancel(deviceCode: string): { canceled: boolean } {
    return { canceled: this.oauthSessions.delete(deviceCode.trim()) }
  }

  connectionStatus(): GitHubOAuthConnectionStatus {
    const connection = this.repository.getOAuthConnection()
    if (connection) {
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

    const appConfigured = Boolean(process.env.AIB_GITHUB_APP_ID?.trim() && process.env.AIB_GITHUB_APP_PRIVATE_KEY_PEM?.trim())
    return {
      connected: appConfigured,
      authMode: appConfigured ? 'github_app_install' : undefined,
      installationsCount: this.repository.listInstallations().length
    }
  }

  async listInstallations(): Promise<GitHubInstallationSummary[]> {
    await this.syncInstallationsFromGitHub()
    return this.repository.listInstallations().map((installation) => ({
      installationId: installation.installationId,
      accountLogin: installation.accountLogin,
      repositorySelection: installation.repositorySelection
    }))
  }

  async syncInstallations(): Promise<{ synced: boolean; installationsCount: number }> {
    const count = await this.syncInstallationsFromGitHub()
    return { synced: true, installationsCount: count }
  }

  async listRepos(): Promise<GitHubRepoSummary[]> {
    const installations = await this.fetchInstallationsForDiscovery()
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
    await this.assertRepoBelongsToInstallation(binding.installationId, binding.owner, binding.repo)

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

  async overlordPublishStart(input: GitHubOverlordPublishInput): Promise<GitHubOverlordPublishResult> {
    this.assertOverlordPublishEnabled()
    this.requireWorkspace(input.workspaceId)
    const key = this.publishStatusKey(input.workspaceId, input.sessionId)
    const publishBranch = this.buildPublishBranch(input.workspaceId, input.sessionId)

    this.publishStatusByKey.set(key, {
      state: 'running',
      workspaceId: input.workspaceId,
      sessionId: input.sessionId,
      publishBranch
    })

    try {
      await this.assertInstallationPreflight(input)
      const summary = await this.resolvePublishSummary(input)
      const repoPath = this.resolveRepoPath(input)
      const commitSha = await this.publishSquashCommit(input, publishBranch, summary, repoPath)
      const status: GitHubOverlordPublishStatus = {
        state: 'completed',
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        publishBranch,
        commitSha
      }
      this.publishStatusByKey.set(key, status)
      return {
        installationId: input.installationId,
        publishBranch,
        commitSha
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.publishStatusByKey.set(key, {
        state: 'failed',
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        publishBranch,
        error: message
      })
      throw error
    }
  }

  overlordPublishStatus(workspaceId: string, sessionId: string): GitHubOverlordPublishStatus {
    this.assertOverlordPublishEnabled()
    const key = this.publishStatusKey(workspaceId, sessionId)
    return this.publishStatusByKey.get(key) ?? {
      state: 'idle',
      workspaceId,
      sessionId
    }
  }

  async overlordPrCreateOrUpdate(input: GitHubOverlordPublishInput): Promise<GitHubPullRequestSummary> {
    this.assertOverlordPublishEnabled()
    this.requireWorkspace(input.workspaceId)
    await this.assertInstallationPreflight(input)
    const summary = await this.resolvePublishSummary(input)
    const publishBranch = this.buildPublishBranch(input.workspaceId, input.sessionId)
    const installationToken = await this.createInstallationToken(input.installationId, {
      repositories: [input.repo],
      permissions: {
        contents: 'write',
        pull_requests: 'write'
      }
    })

    const encodedOwner = encodeURIComponent(input.owner)
    const encodedRepo = encodeURIComponent(input.repo)
    const createResponse = await this.requestJsonWithStatus<GitHubCreatePullRequestResponse>(
      `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/pulls`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${installationToken.token}`
        },
        body: JSON.stringify({
          title: input.title.trim(),
          head: publishBranch,
          base: input.baseBranch.trim(),
          body: summary
        })
      }
    )

    if (createResponse.status === 201 || createResponse.status === 200) {
      const mapped = this.mapPullRequestSummary(createResponse.data, input.baseBranch.trim(), publishBranch, input.title.trim())
      this.updateStatusWithPr(input.workspaceId, input.sessionId, mapped)
      return mapped
    }

    if (createResponse.status !== 422) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: `GitHub API request failed (${createResponse.status}).`,
        technicalDetail: JSON.stringify(createResponse.data).slice(0, 400)
      })
    }

    const pulls = await this.requestJson<GitHubCreatePullRequestResponse[]>(
      `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/pulls?state=open&head=${encodeURIComponent(`${input.owner}:${publishBranch}`)}&base=${encodeURIComponent(input.baseBranch.trim())}`,
      {
        headers: {
          Authorization: `Bearer ${installationToken.token}`
        }
      }
    )
    const existing = pulls[0]
    if (!existing?.number) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'Pull request could not be created or located for update.',
        technicalDetail: JSON.stringify(createResponse.data).slice(0, 400)
      })
    }

    const updated = await this.requestJson<GitHubCreatePullRequestResponse>(
      `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/pulls/${existing.number}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${installationToken.token}`
        },
        body: JSON.stringify({
          title: input.title.trim(),
          body: summary,
          base: input.baseBranch.trim()
        })
      }
    )
    const mapped = this.mapPullRequestSummary(updated, input.baseBranch.trim(), publishBranch, input.title.trim(), existing.number)
    this.updateStatusWithPr(input.workspaceId, input.sessionId, mapped)
    return mapped
  }

  private assertOverlordPublishEnabled(): void {
    const value = process.env.AIB_GITHUB_OVERLORD_PUBLISH_V1?.trim().toLowerCase()
    const enabled = value === '1' || value === 'true' || value === 'yes'
    if (!enabled) {
      throw new AppError({
        category: 'PolicyError',
        userMessage: 'Overlord publish flow is disabled.',
        technicalDetail: 'Set AIB_GITHUB_OVERLORD_PUBLISH_V1=1 to enable.'
      })
    }
  }

  private async assertInstallationPreflight(input: GitHubOverlordPublishInput): Promise<void> {
    if (!Number.isInteger(input.installationId) || input.installationId <= 0) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Field "installationId" must be a positive integer.'
      })
    }
    const binding = this.repository.getWorkspaceRepoBindingByRepo(input.workspaceId, input.owner, input.repo)
    if (!binding) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `No binding found for ${input.owner}/${input.repo} in workspace ${input.workspaceId}.`
      })
    }
    if (binding.accessMode !== 'write') {
      throw new AppError({
        category: 'PolicyError',
        userMessage: `Publish blocked: ${input.owner}/${input.repo} is bound as read.`
      })
    }
    if (binding.installationId !== input.installationId) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Installation mismatch for ${input.owner}/${input.repo}. Rebind required.`,
        technicalDetail: `binding.installationId=${binding.installationId}, requested.installationId=${input.installationId}`
      })
    }
    const installation = this.repository.getInstallationById(input.installationId)
    if (!installation) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Installation ${input.installationId} is not available. Sync installations and rebind the repository.`
      })
    }
    await this.assertRepoBelongsToInstallation(input.installationId, input.owner, input.repo)
  }

  private publishStatusKey(workspaceId: string, sessionId: string): string {
    return `${workspaceId.trim()}::${sessionId.trim()}`
  }

  private buildPublishBranch(workspaceId: string, sessionId: string): string {
    const sanitize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9._/-]+/g, '-').replace(/^-+|-+$/g, '')
    const safeWorkspace = sanitize(workspaceId) || 'workspace'
    const safeSession = sanitize(sessionId) || 'session'
    return `overlord/${safeWorkspace}/${safeSession}`
  }

  private async resolvePublishSummary(input: GitHubOverlordPublishInput): Promise<string> {
    const inline = input.summary?.trim()
    if (inline) {
      return inline
    }
    if (!input.reportPath?.trim()) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'Either "summary" or "reportPath" is required.'
      })
    }
    try {
      const fromFile = await readFile(input.reportPath, 'utf8')
      const normalized = fromFile.trim()
      if (!normalized) {
        throw new Error('empty report file')
      }
      return normalized
    } catch (error) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `Report file could not be read: ${input.reportPath}.`,
        technicalDetail: error instanceof Error ? error.message : String(error)
      })
    }
  }

  private resolveRepoPath(input: GitHubOverlordPublishInput): string {
    if (input.repoPath?.trim()) {
      return input.repoPath.trim()
    }
    if (input.reportPath?.trim()) {
      return dirname(input.reportPath.trim())
    }
    throw new AppError({
      category: 'ValidationError',
      userMessage: 'Field "repoPath" is required when "reportPath" is not provided.'
    })
  }

  private async publishSquashCommit(
    input: GitHubOverlordPublishInput,
    publishBranch: string,
    summary: string,
    repoPath: string
  ): Promise<string> {
    const installationToken = await this.createInstallationToken(input.installationId, {
      repositories: [input.repo],
      permissions: {
        contents: 'write'
      }
    })
    const gitEnv = this.tokenizedGitEnv(installationToken.token)

    await this.runGit(['rev-parse', '--is-inside-work-tree'], repoPath, gitEnv)
    await this.runGit(['fetch', 'origin', input.baseBranch.trim()], repoPath, gitEnv)

    const baseSha = await this.runGit(['rev-parse', `origin/${input.baseBranch.trim()}`], repoPath, gitEnv)
    const treeSha = await this.runGit(['rev-parse', 'HEAD^{tree}'], repoPath, gitEnv)

    const messageTitle = input.title.trim()
    const messageBody = [
      `Session: ${input.sessionId}`,
      '',
      summary
    ].join('\n')
    const commitSha = await this.runGit(
      ['commit-tree', treeSha, '-p', baseSha, '-m', messageTitle, '-m', messageBody],
      repoPath,
      {
        ...gitEnv,
        GIT_AUTHOR_NAME: process.env.AIB_GITHUB_OVERLORD_AUTHOR_NAME?.trim() || 'overlord[bot]',
        GIT_AUTHOR_EMAIL: process.env.AIB_GITHUB_OVERLORD_AUTHOR_EMAIL?.trim() || 'overlord@agent-in-a-box.local',
        GIT_COMMITTER_NAME: process.env.AIB_GITHUB_OVERLORD_COMMITTER_NAME?.trim() || 'overlord[bot]',
        GIT_COMMITTER_EMAIL: process.env.AIB_GITHUB_OVERLORD_COMMITTER_EMAIL?.trim() || 'overlord@agent-in-a-box.local'
      }
    )

    await this.runGit(
      ['push', 'origin', `${commitSha}:refs/heads/${publishBranch}`, '--force'],
      repoPath,
      gitEnv
    )

    return commitSha
  }

  private tokenizedGitEnv(token: string): NodeJS.ProcessEnv {
    const basic = Buffer.from(`x-access-token:${token}`, 'utf8').toString('base64')
    return {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_HTTP_USER_AGENT: 'agent-in-a-box-overlord',
      GIT_ASKPASS: '',
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
      GIT_CONFIG_KEY_1: 'credential.helper',
      GIT_CONFIG_VALUE_1: ''
    }
  }

  private runGit(args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn('git', args, {
        cwd,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk) => {
        stdout += String(chunk)
      })
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk)
      })

      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout.trim())
          return
        }
        const detail = stderr.trim() || stdout.trim() || `git exited with code ${code ?? 1}`
        reject(new AppError({
          category: 'RuntimeError',
          userMessage: `Git command failed in ${cwd}.`,
          technicalDetail: detail
        }))
      })

      child.on('error', (error) => {
        reject(new AppError({
          category: 'RuntimeError',
          userMessage: 'Git command failed to start.',
          technicalDetail: error.message
        }))
      })
    })
  }

  private mapPullRequestSummary(
    response: GitHubCreatePullRequestResponse,
    baseBranch: string,
    headBranch: string,
    title: string,
    fallbackNumber?: number
  ): GitHubPullRequestSummary {
    const pullRequestNumber = response.number ?? fallbackNumber
    const pullRequestUrl = response.html_url?.trim()
    if (!pullRequestNumber || !pullRequestUrl) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'GitHub pull request response was incomplete.',
        technicalDetail: JSON.stringify(response).slice(0, 400)
      })
    }
    const stateRaw = response.state === 'closed' ? 'closed' : 'open'
    return {
      pullRequestNumber,
      pullRequestUrl,
      state: stateRaw,
      title: response.title?.trim() || title,
      baseBranch: response.base?.ref?.trim() || baseBranch,
      headBranch: response.head?.ref?.trim() || headBranch
    }
  }

  private updateStatusWithPr(workspaceId: string, sessionId: string, pr: GitHubPullRequestSummary): void {
    const key = this.publishStatusKey(workspaceId, sessionId)
    const existing = this.publishStatusByKey.get(key)
    if (!existing) {
      return
    }
    this.publishStatusByKey.set(key, {
      ...existing,
      pullRequestNumber: pr.pullRequestNumber,
      pullRequestUrl: pr.pullRequestUrl
    })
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

  private async fetchAppInfo(): Promise<GitHubAppInfoResponse> {
    return this.requestJson<GitHubAppInfoResponse>(`${GITHUB_API_BASE}/app`, {
      headers: {
        Authorization: `Bearer ${this.createAppJwt()}`
      }
    })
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
        pull_requests?: 'read' | 'write'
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

  private async syncInstallationsFromGitHub(): Promise<number> {
    const installations = await this.fetchInstallationsForDiscovery()
    this.repository.replaceInstallations(installations.map((installation) => ({
      installationId: installation.id,
      accountLogin: installation.account?.login ?? `installation-${installation.id}`,
      accountType: this.normalizeAccountType(installation.account?.type),
      repositorySelection: this.normalizeRepositorySelection(installation.repository_selection),
      permissionsJson: JSON.stringify(installation.permissions ?? {})
    })))
    return installations.length
  }

  private async fetchInstallationsForDiscovery(): Promise<GitHubInstallationResponse[]> {
    const connection = this.repository.getOAuthConnection()
    if (connection) {
      const token = this.secrets.get(connection.accessTokenRef)
      if (token) {
        return this.fetchUserInstallations(token)
      }
    }
    return this.fetchAppInstallations()
  }

  private async fetchAppInstallations(): Promise<GitHubInstallationResponse[]> {
    const response = await this.requestJson<GitHubUserInstallationsResponse | GitHubInstallationResponse[]>(
      `${GITHUB_API_BASE}/app/installations?per_page=100`,
      {
        headers: {
          Authorization: `Bearer ${this.createAppJwt()}`
        }
      }
    )

    if (Array.isArray(response)) {
      return response
    }
    return response.installations ?? []
  }

  private async fetchUserInstallations(oauthToken: string): Promise<GitHubInstallationResponse[]> {
    const response = await this.requestJson<GitHubUserInstallationsResponse>(`${GITHUB_API_BASE}/user/installations`, {
      headers: {
        Authorization: `Bearer ${oauthToken}`
      }
    })
    return response.installations ?? []
  }

  private async assertRepoBelongsToInstallation(installationId: number, owner: string, repo: string): Promise<void> {
    const encodedOwner = encodeURIComponent(owner.trim())
    const encodedRepo = encodeURIComponent(repo.trim())
    try {
      const installation = await this.requestJson<GitHubRepoInstallationResponse>(
        `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}/installation`,
        {
          headers: {
            Authorization: `Bearer ${this.createAppJwt()}`
          }
        }
      )

      if (!installation.id || installation.id !== installationId) {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Repository ${owner}/${repo} is no longer accessible via installation ${installationId}. Rebind required.`
        })
      }
    } catch (error) {
      if (error instanceof AppError && error.category === 'IntegrationError') {
        throw new AppError({
          category: 'ValidationError',
          userMessage: `Repository ${owner}/${repo} is no longer accessible via installation ${installationId}. Rebind required.`,
          technicalDetail: error.technicalDetail
        })
      }
      throw error
    }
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
      method?: 'GET' | 'POST' | 'PATCH'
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

  private async requestJsonWithStatus<T>(
    url: string,
    options?: {
      headers?: Record<string, string>
      method?: 'GET' | 'POST' | 'PATCH'
      body?: string
    }
  ): Promise<{ status: number; data: T }> {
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

    const raw = await response.text()
    let data: T
    try {
      data = raw ? JSON.parse(raw) as T : {} as T
    } catch {
      data = { } as T
    }
    return {
      status: response.status,
      data
    }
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
