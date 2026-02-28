import { randomUUID } from 'node:crypto'
import type { McpToolCreateInput, McpToolUpdateInput } from '../../../shared/contracts'
import { AppError } from '../domain/errors'
import type { McpToolRepository } from '../repositories/mcp.repository'
import type { SecretStore } from '../adapters/secret-store'
import type { RuntimeAdapterDockerCli } from '../runtime/docker-runtime'
import type { LoggingModule } from './logging.module'

const WRAPPER_CONTAINER_NAME = 'aib-mcp-wrapper'

export class MCPModule {
  constructor(
    private readonly repository: McpToolRepository,
    private readonly secretStore: SecretStore,
    private readonly runtime: RuntimeAdapterDockerCli,
    private readonly logging: LoggingModule
  ) {}

  async list() {
    await this.runtime.ensureWrapperRunning(WRAPPER_CONTAINER_NAME)
    return this.repository.list().map((tool) => ({
      id: tool.id,
      name: tool.name,
      command: tool.command,
      args: tool.args,
      status: tool.status,
      quota: tool.quota ?? undefined,
      secretRef: tool.secretRef
    }))
  }

  async create(input: McpToolCreateInput) {
    if (!input.name?.trim() || !input.command?.trim()) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: 'MCP tool requires name and command.'
      })
    }

    await this.runtime.ensureWrapperRunning(WRAPPER_CONTAINER_NAME)

    const id = randomUUID()
    const secretRef = input.secretValue ? this.secretStore.set(`mcp:${id}`, input.secretValue) : null
    const record = this.repository.create({
      id,
      name: input.name.trim(),
      command: input.command.trim(),
      args: input.args ?? [],
      status: 'stopped',
      secretRef
    })

    this.logging.logApp('info', 'mcp.create', `MCP tool ${record.name} created.`)

    return {
      id: record.id,
      name: record.name,
      command: record.command,
      args: record.args,
      status: record.status,
      quota: record.quota ?? undefined,
      secretRef: record.secretRef
    }
  }

  async update(input: McpToolUpdateInput) {
    const current = this.repository.getById(input.id)
    if (!current) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `MCP tool ${input.id} not found.`
      })
    }

    if (input.status === 'running') {
      await this.runtime.ensureWrapperRunning(WRAPPER_CONTAINER_NAME)
    }

    const updated = this.repository.update(input.id, {
      name: input.name,
      command: input.command,
      args: input.args,
      status: input.status
    })

    return {
      id: updated.id,
      name: updated.name,
      command: updated.command,
      args: updated.args,
      status: updated.status,
      quota: updated.quota ?? undefined,
      secretRef: updated.secretRef
    }
  }

  async delete(id: string) {
    const current = this.repository.getById(id)
    if (!current) {
      throw new AppError({
        category: 'ValidationError',
        userMessage: `MCP tool ${id} not found.`
      })
    }

    this.repository.remove(id)
    this.secretStore.delete(`mcp:${id}`)
    this.logging.logApp('info', 'mcp.delete', `MCP tool ${current.name} deleted.`)
    return { id }
  }

  setSecret(key: string, value: string) {
    const ref = this.secretStore.set(key, value)
    this.logging.logApp('info', 'secret.set', `Secret ${key} updated.`)
    return { key, ref, exists: true }
  }

  deleteSecret(key: string) {
    this.secretStore.delete(key)
    this.logging.logApp('info', 'secret.delete', `Secret ${key} deleted.`)
    return { key }
  }

  getSecretRef(key: string) {
    return this.secretStore.getRef(key)
  }
}
