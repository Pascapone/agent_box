import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workspaceModule = readFileSync('src/main/backend/services/workspace.module.ts', 'utf8')
const validators = readFileSync('src/main/backend/utils/validators.ts', 'utf8')
const redaction = readFileSync('src/main/backend/utils/redaction.ts', 'utf8')
const bootstrapEnv = readFileSync('src/main/bootstrap-env.ts', 'utf8')

assert.match(workspaceModule, /Delete blocked: confirmation name does not match exactly/)
assert.match(workspaceModule, /NAME_PATTERN/)
assert.match(workspaceModule, /portAvailability/)
assert.match(validators, /ensureString\(/)
assert.match(validators, /ensureNumber\(/)
assert.match(validators, /ValidationError/)
assert.match(redaction, /REDACTED/)
assert.match(bootstrapEnv, /AIB_ENV_FILE/)
assert.match(bootstrapEnv, /process\.execPath/)
assert.match(bootstrapEnv, /process\.resourcesPath/)
assert.match(bootstrapEnv, /fileURLToPath\(import\.meta\.url\)/)

console.log('unit policy/safety checks passed')
