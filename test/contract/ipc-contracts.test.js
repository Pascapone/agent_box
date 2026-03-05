import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const contracts = readFileSync('src/shared/contracts.ts', 'utf8')

assert.match(contracts, /export type IpcResult<T> = IpcSuccess<T> \| IpcFailure/)
assert.match(contracts, /ok: true/)
assert.match(contracts, /ok: false/)
assert.match(contracts, /ValidationError/)
assert.match(contracts, /PolicyError/)
assert.match(contracts, /RuntimeError/)
assert.match(contracts, /IntegrationError/)
assert.match(contracts, /PersistenceError/)

for (const prop of ['dockerStatus', 'vscodePath', 'defaultBaseImage', 'defaultWorkspacePath']) {
  assert.match(contracts, new RegExp(prop))
}

assert.match(contracts, /WorkspacePortMapping/)
assert.match(contracts, /workspace\.portAvailability/)
assert.match(contracts, /workspace_conflict/)
assert.match(contracts, /host_in_use/)
assert.match(contracts, /github\.install\.start/)
assert.match(contracts, /github\.oauth\.start/)
assert.match(contracts, /github\.oauth\.poll/)
assert.match(contracts, /github\.oauth\.cancel/)
assert.match(contracts, /github\.installations\.list/)
assert.match(contracts, /github\.installation\.sync/)
assert.match(contracts, /github\.workspaceRepo\.bind/)
assert.match(contracts, /github\.overlord\.publish\.start/)
assert.match(contracts, /github\.overlord\.publish\.status/)
assert.match(contracts, /github\.overlord\.pr\.createOrUpdate/)
assert.match(contracts, /GitAccessMode/)
assert.match(contracts, /installationId: number/)

console.log('contract checks passed')
