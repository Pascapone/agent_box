# Implementierungsplan: GitHub App + OAuth Login + Fine-Grained Repo Access

Stand: 2026-03-02  
Scope: Naechste Session Umsetzung (mehrphasig)  
Bezug: `specs/github-cli-repo-access/spec.md` (aktuell v1.1.0, muss in Phase 0 erweitert werden)

## 1. Zielbild

Endzustand fuer Nutzer:
- Nutzer fuehrt nur `aib-github login` aus (kein manuelles App-Credential-Eingeben).
- Nutzer waehlt in `aib-github select` Repositories und Access Mode `read|write`.
- Git-Operationen laufen mit **GitHub App Installation Tokens**, die auf Repositories und Rechte eingeschraenkt sind.
- `read` bedeutet technisch erzwungen: `contents: read` Token; `write` bedeutet `contents: write`.

Kernaussage:
- OAuth-Login bleibt fuer UX erhalten.
- Fine-grained Enforcement erfolgt ueber GitHub App Installation + Installation Token Downscoping.

## 2. Problem des aktuellen MVP

Aktueller Stand (OAuth App MVP):
- Device Flow liefert User Access Token.
- `read|write` wird hauptsaechlich produktseitig erzwungen.
- Keine echte Repo-Level-Tokenbegrenzung auf GitHub-Seite.

Folge:
- Nutzerkontrolle ist aus Produktsicht gut, aber kryptographisch/API-seitig nicht fein granular abgesichert.

## 3. Zielarchitektur (v2)

## 3.1 Auth- und Autorisierungsmodell

1. CLI Login (`aib-github login`) startet Device Flow fuer GitHub App User Authorization.
2. Backend speichert User Access Token (verschluesselt).
3. Backend ermittelt Installationen der GitHub App, auf die der User Zugriff hat.
4. Repo-Liste wird aus App-Installation(en) bereitgestellt.
5. Bei `clone/pull/push` erzeugt Backend kurzlebiges Installation Token:
   - `repositories: [<repo>]`
   - `permissions: { contents: read|write }`
6. Token wird nur fuer den konkreten Git-Befehl verwendet.

## 3.2 Enforcement

- `read`: `contents: read` Installation Token (plus Produkt-Policy bleibt aktiv).
- `write`: `contents: write` Installation Token.
- Repo muss zur ausgewaehlten Installation gehoeren.
- Kein Fallback auf ungebundene User-Tokens fuer Git-Ops.

## 4. GitHub App Voraussetzungen (Operator)

Operator konfiguriert einmalig:
- GitHub App anlegen.
- Permissions:
  - Repository permissions: `Contents` mindestens Read/Write.
- Installation:
  - Nutzer waehlt `Selected repositories` oder `All repositories`.
- Env (Host):
  - `AIB_GITHUB_APP_ID`
  - `AIB_GITHUB_APP_PRIVATE_KEY_PEM` (oder Secret-Ref im Host)
  - `AIB_GITHUB_OAUTH_CLIENT_ID`
  - optional `AIB_GITHUB_OAUTH_CLIENT_SECRET`
  - optional `AIB_GITHUB_OAUTH_SCOPE`

Hinweis:
- App-Private-Key bleibt strikt im Host-Backend, nie im Workspace-Container.

## 5. Datenmodell und Migrationen

Neue/angepasste Tabellen:

1. `github_oauth_connections` (besteht bereits)
- Erweitern um:
  - `github_user_id` (nullable -> spaeter required)
  - `login` (falls noch nicht vorhanden, beibehalten)
  - optional `refresh_token_ref`, `refresh_expires_at` (wenn genutzt)

2. `github_installations_cache` (neu)
- `installation_id` (PK)
- `account_login`
- `account_type`
- `repository_selection`
- `permissions_json`
- `synced_at`

3. `workspace_repo_bindings` (bestehend)
- `installation_id` muss gesetzt sein fuer App-v2 Bindings.
- `owner`, `repo`, `access_mode` bleibt.
- Optional zusaetzlich `repository_id` fuer robuste Zuordnung.

4. Optionale relationale Konsistenz:
- FK `workspace_repo_bindings.installation_id -> github_installations_cache.installation_id` (soft, falls Cache volatile sein soll ggf. ohne FK).

Migrationen:
- `0008_github_app_fine_grained.sql` anlegen:
  - Tabellen/Spalten anlegen
  - bestaende OAuth-MVP-Daten in kompatiblen Zustand migrieren
  - klare Markierung fuer Legacy-Bindings ohne Installation

## 6. Contracts / IPC / Module API

## 6.1 Neue oder angepasste Shared Contracts (`src/shared/contracts.ts`)

- `GitHubConnectionStatusV2`
  - `connected`
  - `login`
  - `authMode: 'github_app_oauth'`
  - `installationsCount`

- `GitHubInstallationSummary`
  - `installationId`
  - `accountLogin`
  - `repositorySelection`

- `GitHubRepoSummary`
  - `installationId` (required)
  - `repositoryId`
  - `owner`
  - `name`
  - `fullName`
  - `private`
  - `defaultBranch`

- `WorkspaceRepoBindingUpsertInput`
  - `installationId` required (v2)

## 6.2 IPC Kanaele

Beibehalten/Anpassen:
- `github.oauth.start`
- `github.oauth.poll`
- `github.oauth.cancel`
- `github.connect.status`
- `github.repos.list` (liefert jetzt App-installationsbasierte Repos)
- `github.workspaceRepo.bind` (installationId Pflicht)
- `github.auth.tokenForRepo` (liefert Installation Token)

Neu:
- `github.installations.list` (wieder einfuehren, aber App-v2 Semantik)
- optional `github.installation.sync` (manueller Refresh)

Legacy:
- Alte OAuth-MVP-Semantik dokumentiert als deprecated.

## 7. Backend-Arbeitspakete

## Paket A: Spec-Update (Pflicht vor Code)
- `specs/github-cli-repo-access/spec.md` auf v1.2.0 heben:
  - Architektur: GitHub App + OAuth + Installation Tokens.
  - Akzeptanzkriterien auf echte Fine-Grained-Auth erweitern.
- Validator laufen lassen:
  - `python .agents/skills/spec-driven-development/scripts/validate_specs.py`

## Paket B: GitHubModule Refactor
- Datei: `src/main/backend/services/github.module.ts`
- Trennung in Subflows:
  - `oauthStart/oauthPoll/oauthCancel`
  - `listInstallationsForUser()`
  - `listReposForInstallations()`
  - `createInstallationTokenForBinding()`
- App JWT Erstellung aus `AIB_GITHUB_APP_ID` + `AIB_GITHUB_APP_PRIVATE_KEY_PEM`.

## Paket C: Installation Discovery + Repo Aggregation
- User Token:
  - Installationen abrufen (User-sichtbar)
- App JWT:
  - Repo-Liste pro Installation abrufen
- Ergebnis:
  - Aggregierte Repo-Liste mit `installationId`.

## Paket D: Token Issuance fuer Git Ops
- `tokenForRepo`:
  1. Binding laden
  2. Installation + Repo validieren
  3. Installation Token mit Downscope erzeugen:
     - `repositories: [binding.repo]`
     - `permissions.contents = read|write`
  4. Rueckgabe inkl. `expiresAt`

## Paket E: Repository Layer
- `github.repository.ts` erweitern:
  - Installation-Cache Upsert/List/Get
  - Binding mit required `installationId`
  - Optional `repositoryId` support

## Paket F: IPC Register + Validatoren
- `register-ipc.ts`:
  - `github.installations.list` handler (v2)
  - Payload-Validation fuer required `installationId`.

## Paket G: Security / Logging
- Sicherstellen:
  - Keine Ausgabe von JWT/User/Installation Tokens in Logs.
  - Redaction-Regeln fuer neue Felder.
  - Fehlertexte handlungsorientiert, technische Details nur intern.

## 8. CLI-Arbeitspakete

## Paket H: Login UX bleibt einfach
- `aib-github login` bleibt Device-Flow UX.
- Nach erfolgreichem Login:
  - optional Hinweis falls App nicht installiert ist.

## Paket I: Installation-aware Repo Selection
- `aib-github repos` zeigt `installationId` pro Repo.
- `aib-github select` speichert neben owner/repo auch `installationId`.
- UI-Text klar:
  - `owner/repo (installation: <id>)`.

## Paket J: Git Ops ueber Installation Tokens
- `clone/pull/push` rufen nur `tokenForRepo` auf.
- Kein direkter Einsatz von OAuth User Token fuer Git-Kommandos.
- `push` blockiert weiterhin bei `read`.

## 9. Rollout-Plan

Phase 1 (kompatibel):
- Backend kann sowohl alte OAuth-MVP Bindings lesen als auch neue App-v2 Bindings erzeugen.
- Neue Bindings nur noch mit `installationId`.

Phase 2 (harter Umstieg):
- Legacy-Bindings ohne `installationId` als invalid markieren.
- Optional Migrationsassistent:
  - `aib-github select --rebind`.

Phase 3:
- Deprecated Pfade entfernen.

## 10. Teststrategie (Muss)

1. Unit
- App JWT Erstellung und Ablauf.
- Token downscoping (`read` vs `write`).
- Fehlerpfade:
  - Installation nicht vorhanden
  - Repo nicht in Installation
  - denied/expired im OAuth-Poll.

2. Integration
- Stubbed GitHub API:
  - Login happy path
  - Installationsliste
  - Repoaggregation ueber mehrere Installationen
  - Installation token issuance.

3. Contract
- `github.installations.list` (v2) und geaenderte Payloads.
- `github.workspaceRepo.bind` mit required `installationId`.

4. E2E manuell
- Login ohne Secret-Eingabe im Container.
- Repoauswahl mit expliziter Installation.
- `clone/pull` bei read.
- `push` bei read blockiert, bei write erlaubt.

## 11. Risiken und Mitigations

1. Org-Repos nicht sichtbar
- Mitigation: klare CLI-Hinweise fuer fehlende App-Installation/Org-Approval.

2. Token-Erzeugung fehlschlaegt bei Permissions-Mismatch
- Mitigation: upfront validation + konkrete Fehlermeldung mit Repo/Permission.

3. Komplexere API-Interaktion (User token + App JWT kombiniert)
- Mitigation: klare Service-Layer-Trennung und API-stubs in Integrationstests.

4. Betriebsaufwand fuer Private Key Handling
- Mitigation: Host-only env/secret management dokumentieren; nie Container-seitig.

## 12. Aufwandsschaetzung

Gesamt: 2.5 bis 4.5 Arbeitstage

- Spec + Contracts + Migration: 0.5-1 Tag
- Backend Refactor + Tokening: 1-1.75 Tage
- CLI Anpassungen: 0.5-1 Tag
- Tests + Doku + Rollout-Fixes: 0.5-0.75 Tage

## 13. Konkrete Startreihenfolge naechste Session

1. Spec auf v1.2.0 aktualisieren und validieren.
2. Migration `0008_github_app_fine_grained.sql` + Repository Layer.
3. `contracts.ts` + `preload/index.ts`.
4. `github.module.ts` Refactor (OAuth + Installations + Installation Tokens).
5. `register-ipc.ts` inkl. `github.installations.list` v2.
6. CLI `repos/select/bindings` installation-aware machen.
7. Git Ops auf Installation Tokens finalisieren.
8. Tests (typecheck, unit/integration/e2e/contract).
9. Operator Guide aktualisieren (`.env`, App-ID, Private Key, Installations-Flow).

## 14. Session-Definition of Done

- Nutzer kann einloggen ohne manuelle Credential-Eingabe im Container.
- Nutzer kann Repos + `read|write` auswaehlen.
- GitHub-seitig sind Tokens repo- und permission-begrenzt.
- Tests und Spec-Validator laufen gruen.
