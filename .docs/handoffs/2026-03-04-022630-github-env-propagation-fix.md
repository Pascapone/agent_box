# Handoff: GitHub Install-First Env Propagation + CLI Install Reliability

## Session Metadata
- Created: 2026-03-04 02:26:30
- Project: C:\Users\pasca\Coding\agent-in-a-box
- Branch: master
- Session duration: ~2h

### Recent Commits (for context)
  - 0f44637 checkpoint: before implementing new github app auth flow
  - c160ca5 pre rework
  - e8df46d skill setup
  - f4b99d9 imlemented connect shell
  - 513a676 ui fixes

## Handoff Chain

- **Continues from**: [2026-03-01-220553-layout-runtime-debug-mode-ready.md](./2026-03-01-220553-layout-runtime-debug-mode-ready.md)
  - Previous title: Layout Runtime Debug Mode vorbereitet, frische Session sofort startklar
- **Supersedes**: None

## Current State Summary

The issue "aib-github install fails in fresh workspace containers" is fixed. Root cause was twofold: (1) install URL/slug env was not reliably available in workspace containers, and (2) main process `.env` loading depended on `process.cwd()`, which is brittle for packaged app startups. Workspace creation now auto-resolves GitHub install URL via backend (`github.installStart`) and injects it into container env. CLI install error messaging was improved and tests/typecheck/spec validation pass.

## Codebase Understanding

### Architecture Overview

- Workspace environment is assembled in `WorkspaceModule.mergeWorkspaceEnvironment(...)` and passed to Docker as `--env KEY=VALUE`.
- Runtime layer (`docker-runtime.ts`) only forwards env; resolution/business logic belongs in services.
- GitHub install URL authority already existed in backend (`GitHubModule.installStart()`), so reusing that for container env avoids duplicated resolution logic.
- Main process env bootstrapping is in `src/main/bootstrap-env.ts`; this affects all service-level `process.env` access.

### Critical Files

| File | Purpose | Relevance |
|------|---------|-----------|
| src/main/backend/services/workspace.module.ts | Builds workspace runtime config and merged container env | Main fix for env propagation + install URL injection |
| src/main/backend/ipc/register-ipc.ts | Wires modules and dependencies | Injected `github.installStart` resolver into `WorkspaceModule` |
| src/main/bootstrap-env.ts | Loads `.env` into process env | Hardened to resolve `.env` from multiple runtime paths |
| tools/aib_github_cli/aib_github.py | In-container CLI for install/select/publish | Improved `install` failure message for missing URL/slug |
| .docs/guides/github-app-install-first-operator-guide.md | Operator-facing troubleshooting | Added note for env-bootstrap path issue and `AIB_ENV_FILE` fallback |

### Key Patterns Discovered

- Keep Docker adapter dumb and pure transport; apply business defaults and fallbacks in service modules.
- Prefer backend contract reuse (`installStart`) over duplicating GitHub App URL derivation in multiple places.
- Workspace creation should stay best-effort for convenience enrichments (log warnings, avoid hard fail if GitHub install URL cannot be resolved).

## Work Completed

### Tasks Finished

- [x] Reproduced issue path and confirmed container env mismatch with user reports.
- [x] Added workspace env propagation for `AIB_GITHUB_APP_INSTALL_URL` and `AIB_GITHUB_APP_SLUG`.
- [x] Improved CLI install error text to actionable message.
- [x] Hardened main-process `.env` loading with multi-path resolution and `AIB_ENV_FILE` override.
- [x] Added auto-injection of resolved install URL during workspace create via `github.installStart`.
- [x] Added/updated checks and ran test/typecheck/spec validation.
- [x] Documented troubleshooting note in operator guide.

### Files Modified

| File | Changes | Rationale |
|------|---------|-----------|
| src/main/backend/services/workspace.module.ts | Added install env keys, async env merge, optional `githubInstallResolver`, auto-resolve/inject install URL, warning log on resolver failure | Ensure fresh containers always get install URL without requiring manual slug/url env |
| src/main/backend/ipc/register-ipc.ts | Instantiate `GitHubModule` earlier and pass `async () => githubModule.installStart()` into `WorkspaceModule` | Reuse canonical install URL resolver from backend |
| src/main/bootstrap-env.ts | Added `resolveEnvPath()` with candidates (`AIB_ENV_FILE`, cwd, argv, execPath, resourcesPath, module-relative) | Fix `.env` discovery in packaged/non-cwd launches |
| tools/aib_github_cli/aib_github.py | `cmd_install` now maps missing-credentials path to explicit "set install URL/slug" message | Better operator UX and faster diagnosis in container |
| test/unit/policy-and-safety.test.js | Added assertions for bootstrap env resolver patterns | Regression safety for env bootstrap behavior |
| .docs/guides/github-app-install-first-operator-guide.md | Added troubleshooting bullet about `.env` path/bootstrap and `AIB_ENV_FILE` fallback | Operational note to prevent repeated incidents |

### Decisions Made

| Decision | Options Considered | Rationale |
|----------|-------------------|-----------|
| Resolve install URL in backend during workspace create | Require slug/url in host `.env` only; copy app credentials into container | Most reliable and secure: container needs only install URL, not app private key |
| Keep workspace create non-failing if resolver fails | Hard fail workspace creation on GitHub config gaps | Workspace feature should not be blocked by optional GitHub setup; warning is sufficient |
| Improve CLI install error text | Keep raw low-level credential error | Faster operator diagnosis and less confusion |
| Harden env bootstrap path resolution | Continue relying on `process.cwd()` | Packaged app launch context varies; multi-candidate resolver is robust |

## Pending Work

### Immediate Next Steps

1. Optional: add a backend/GUI diagnostics surface that shows which env source path was loaded and whether GitHub install URL resolved at startup.
2. Optional: add an integration test around `workspace.create` env payload to assert install URL injection.
3. Optional: add a tiny `aib-github doctor` command in CLI for in-container env checks.

### Blockers/Open Questions

- [ ] No blocker for current flow. Optional enhancements only.

### Deferred Items

- Full UX diagnostics (`doctor`/UI panel) deferred to keep this fix focused on reliability.

## Context for Resuming Agent

### Important Context

Primary production issue was not Docker env forwarding itself; it was missing/unstable source env at app process level and missing explicit install URL derivation for containers. With current changes, new workspace containers should have `AIB_GITHUB_APP_INSTALL_URL` injected if backend can resolve install start (from explicit URL, slug, or App API call via credentials). Existing containers created before this fix still need recreation. `Browser auto-open unavailable` from CLI inside container is expected behavior.

### Assumptions Made

- Host has valid GitHub App credentials (`AIB_GITHUB_APP_ID` + `AIB_GITHUB_APP_PRIVATE_KEY_PEM`) when relying on auto-resolution.
- Users run `aib-github install` inside Linux containers without GUI browser.
- Workspace creation should remain available even if GitHub setup is incomplete.

### Potential Gotchas

- If `.env` still isn’t loaded in a packaged deployment, set `AIB_ENV_FILE` explicitly to the correct file path.
- Do not inject App private key into workspace container env; only derived install URL/slug should be propagated.
- Debugging by checking old containers can mislead; env is fixed at container create-time, so always verify on newly created container.

## Environment State

### Tools/Services Used

- Docker Desktop (engine access required for container inspect).
- Node/Electron app local dev runtime.
- npm scripts: `test`, `typecheck`.
- Spec validator: `.agents/skills/spec-driven-development/scripts/validate_specs.py`.

### Active Processes

- Docker containers observed during debugging:
  - `aib-mcp-wrapper` (running)
  - `agent-box-secrets-proxy` (running)
- Multiple exited test/old containers existed.

### Environment Variables

- `AIB_GITHUB_APP_ID`
- `AIB_GITHUB_APP_PRIVATE_KEY_PEM`
- `AIB_GITHUB_APP_SLUG`
- `AIB_GITHUB_APP_INSTALL_URL`
- `AIB_GITHUB_OAUTH_CLIENT_ID`
- `AIB_GITHUB_OAUTH_SCOPE`
- `AIB_ENV_FILE`
- `AIB_GITHUB_OVERLORD_PUBLISH_V1`

## Related Resources

- `.docs/guides/github-app-install-first-operator-guide.md`
- `src/main/backend/services/workspace.module.ts`
- `src/main/backend/services/github.module.ts`
- `src/main/backend/ipc/register-ipc.ts`
- `src/main/bootstrap-env.ts`
- `tools/aib_github_cli/aib_github.py`
- `specs/github-cli-repo-access/spec.md`

## User Feedback

### Session Reflection

**What went well:**
- User provided concrete repro output from container shell quickly.
- We moved from assumptions to direct Docker-level inspection and isolated the actual failure path.
- Fixes stayed localized and passed existing test suite and typecheck.

**What was challenging:**
- Initial symptom looked like container propagation only, but root cause included startup env loading context.
- Distinguishing expected container behavior (no browser auto-open) from real failure required explicit confirmation.

**Time-consuming areas:**
- Tracing full path: host `.env` -> main process `process.env` -> workspace env merge -> docker create env -> in-container CLI behavior.

### Questions for User

1. Soll `AIB_ENV_FILE` in eurer Produktiv-Startlogik dauerhaft gesetzt werden, damit `.env`-Auflösung vollständig deterministisch ist?
2. Wollt ihr als Nächstes einen sichtbaren Diagnostics-Button in der App (statt nur Logs), der GitHub-Env-Readiness pro Workspace anzeigt?

### Suggested Knowledge Additions

| Item | Type | Justification | Priority |
|------|------|---------------|----------|
| `.env` resolution must not rely on `process.cwd()` in packaged Electron app | gotcha | Reproduced production-style issue causing missing workspace envs | HIGH |
| Workspace containers should receive install URL/slug, not app private key | convention | Security boundary + least privilege in container | HIGH |
| `Browser auto-open unavailable` inside container is expected | pattern | Avoid false-positive incident reports | MEDIUM |

### Project Understanding

Rating: 4

Gaps identified: No dedicated automated test yet asserting final Docker env payload in `workspace.create`.

## Immediate Next Steps

1. Optional diagnostics in UI/backend for env-source and resolved install URL visibility.
2. Add integration test asserting workspace env contains resolved `AIB_GITHUB_APP_INSTALL_URL`.
3. Consider `aib-github doctor` for container-side readiness checks.

## Important Context

Main issue was not Docker `--env` forwarding logic itself. The fragile part was env source resolution (`.env` load context) and missing guaranteed install URL derivation for new containers. Workspace create now attempts backend install URL resolution and injects it into container env; existing containers still require recreation.

---

**Security Reminder**: Before finalizing, run `validate_handoff.py` to check for accidental secret exposure.
