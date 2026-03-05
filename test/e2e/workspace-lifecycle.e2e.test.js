import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const registerIpc = readFileSync('src/main/backend/ipc/register-ipc.ts', 'utf8')

for (const channel of [
  'workspace.create',
  'workspace.start',
  'workspace.stop',
  'workspace.delete',
  'workspace.connect',
  'workspace.portAvailability',
  'docker.healthCheck',
  'github.install.start',
  'github.oauth.start',
  'github.oauth.poll',
  'github.oauth.cancel',
  'github.connect.status',
  'github.installations.list',
  'github.installation.sync',
  'github.repos.list',
  'github.workspaceRepo.bind',
  'github.workspaceRepo.list',
  'github.workspaceRepo.unbind',
  'github.auth.tokenForRepo',
  'github.overlord.publish.start',
  'github.overlord.publish.status',
  'github.overlord.pr.createOrUpdate'
]) {
  assert.match(registerIpc, new RegExp(`'${channel}'`))
}

assert.match(registerIpc, /workspaceModule\.delete/)
assert.match(registerIpc, /workspaceModule\.create/)

console.log('e2e lifecycle flow wiring checks passed')
