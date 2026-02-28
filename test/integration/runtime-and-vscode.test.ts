import assert from 'node:assert/strict'
import { RuntimeAdapterDockerCli } from '../../../src/main/backend/runtime/docker-runtime.js'
import { VSCodeConnector } from '../../../src/main/backend/adapters/vscode-connector.js'

class RunnerStub {
  constructor(private readonly responses: Record<string, { code: number; stdout: string; stderr: string } | Array<{ code: number; stdout: string; stderr: string }>>) {}

  async run(command: string, args: string[]) {
    const key = `${command} ${args.join(' ')}`
    const response = this.responses[key]
    if (Array.isArray(response)) {
      if (response.length === 0) {
        return { code: 1, stdout: '', stderr: 'unknown command' }
      }

      return response.shift() ?? { code: 1, stdout: '', stderr: 'unknown command' }
    }

    return response ?? { code: 1, stdout: '', stderr: 'unknown command' }
  }
}

const runtimeHealthy = new RuntimeAdapterDockerCli(
  new RunnerStub({
    'docker version --format {{json .}}': { code: 0, stdout: '{"Client":{}}', stderr: '' },
    'docker image inspect ubuntu:22.04 --format {{.Os}}': { code: 0, stdout: 'linux', stderr: '' }
  })
)

const health = await runtimeHealthy.healthCheck()
assert.equal(health.healthy, true)
await runtimeHealthy.ensureLinuxImage('ubuntu:22.04')

const runtimePolicy = new RuntimeAdapterDockerCli(
  new RunnerStub({
    'docker image inspect mcr.microsoft.com/windows/servercore --format {{.Os}}': { code: 0, stdout: 'windows', stderr: '' }
  })
)
await assert.rejects(runtimePolicy.ensureLinuxImage('mcr.microsoft.com/windows/servercore'), /Linux-based Docker images/)

const runtimeAutoPull = new RuntimeAdapterDockerCli(
  new RunnerStub({
    'docker image inspect node:current-alpine3.23 --format {{.Os}}': [
      { code: 1, stdout: '', stderr: 'No such object: node:current-alpine3.23' },
      { code: 0, stdout: 'linux', stderr: '' }
    ],
    'docker pull node:current-alpine3.23': { code: 0, stdout: 'Status: Downloaded newer image', stderr: '' },
  })
)
await runtimeAutoPull.ensureLinuxImage('node:current-alpine3.23')

const runtimeInvalidImage = new RuntimeAdapterDockerCli(
  new RunnerStub({
    'docker image inspect node:current-alpine3.23. --format {{.Os}}': { code: 1, stdout: '', stderr: 'invalid reference format' }
  })
)
await assert.rejects(runtimeInvalidImage.ensureLinuxImage('node:current-alpine3.23.'), /invalid/i)

const connector = new VSCodeConnector()
const detected = connector.detectWindowsVscodePath()
assert.ok(detected === null || detected.toLowerCase().endsWith('code.exe'))

console.log('integration tests passed')
