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
  'docker.healthCheck'
]) {
  assert.match(registerIpc, new RegExp(`'${channel}'`))
}

assert.match(registerIpc, /workspaceModule\.delete/)
assert.match(registerIpc, /workspaceModule\.create/)

console.log('e2e lifecycle flow wiring checks passed')
