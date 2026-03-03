import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dockerRuntime = readFileSync('src/main/backend/runtime/docker-runtime.ts', 'utf8')
const vscodeConnector = readFileSync('src/main/backend/adapters/vscode-connector.ts', 'utf8')

assert.match(dockerRuntime, /'docker', \['version'/)
assert.match(dockerRuntime, /'docker', \['pull', baseImage\]/)
assert.match(dockerRuntime, /Only Linux-based Docker images are allowed/)
assert.match(dockerRuntime, /invalid reference format/)
assert.match(dockerRuntime, /ensureWrapperRunning/)
assert.match(dockerRuntime, /ensureWorkspaceGithubCli/)
assert.match(dockerRuntime, /requirements\.txt/)
assert.match(vscodeConnector, /detectWindowsVscodePath/)
assert.match(vscodeConnector, /--remote/)
assert.match(vscodeConnector, /attached-container\+/)
assert.match(vscodeConnector, /--folder-uri/)

console.log('integration runtime/vscode checks passed')
