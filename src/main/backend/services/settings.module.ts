import type { SettingsUpdateInput } from '../../../shared/contracts'
import type { RuntimeAdapterDockerCli } from '../runtime/docker-runtime'
import type { SettingsRepository } from '../repositories/settings.repository'
import type { VSCodeConnector } from '../adapters/vscode-connector'

export class SettingsModule {
  constructor(
    private readonly settingsRepository: SettingsRepository,
    private readonly runtime: RuntimeAdapterDockerCli,
    private readonly vscodeConnector: VSCodeConnector
  ) {}

  async getSettings() {
    const docker = await this.runtime.healthCheck()
    return this.settingsRepository.update({
      dockerStatus: docker.healthy ? 'healthy' : 'unhealthy'
    })
  }

  async updateSettings(input: SettingsUpdateInput) {
    return this.settingsRepository.update(input)
  }

  detectVscodePath(): string | null {
    const path = this.vscodeConnector.detectWindowsVscodePath()
    if (path) {
      this.settingsRepository.update({ vscodePath: path })
    }
    return path
  }
}
