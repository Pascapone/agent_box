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

console.log('contract checks passed')
