# Implementierungsplan: GitHub OAuth Device Flow (CLI-first)

Stand: 2026-03-02
Scope: Nächste Session Umsetzung
Bezug: `specs/github-cli-repo-access/spec.md` (v1.1.0)

## 1. Ziel und Problem

Aktueller Stand verlangt fuer `aib-github connect` App-ID, Private-Key und Installation-ID. Das ist fuer Endnutzer unbrauchbar.

Zielzustand:
- Nutzer fuehrt nur `aib-github login` aus.
- CLI zeigt User-Code + URL.
- Nutzer bestaetigt in GitHub.
- Danach kann Nutzer Repos listen, selektieren und clone/pull/push nutzen.
- Kein manueller Key-/App-Credential-Eingabeprozess fuer Endnutzer.

## 2. Ist-Stand (wichtig fuer Migration)

### Bereits implementiert
- Workspace-Container-Provisioning fuer `aib-github` inklusive Python/Pip/Git-Install und CLI-Kopie.
- Repo-Bindings mit `read|write`.
- Git-Operationen via HTTPS mit Header-Injection.

### Aktuelle Auth-Architektur
- `GitHubModule` ist auf GitHub-App JWT + Installation-Token ausgelegt.
- DB-Schema nutzt `github_connections`, `github_installations`, `workspace_repo_bindings`.
- CLI (`tools/aib_github_cli/aib_github.py`) nutzt App-JWT/Installation-Token.

### Hauptschmerz
- Nutzer muss App-Key-Material kennen/eingeben.

## 3. Zielarchitektur OAuth (MVP)

### 3.1 Auth-Flow
1. `aib-github login`
2. Backend startet Device Flow bei GitHub:
   - `POST /login/device/code`
   - liefert `device_code`, `user_code`, `verification_uri`, `expires_in`, `interval`
3. CLI zeigt Code + URL an.
4. CLI pollt Token-Endpunkt:
   - `POST /login/oauth/access_token`
5. Backend speichert `access_token` (verschluesselt) + Scope-Metadaten + Ablauf.

### 3.2 Repo-Flows
- `aib-github repos` nutzt OAuth-Token gegen GitHub REST (`/user/repos` mit geeigneten Parametern).
- `aib-github select` bleibt wie jetzt (Multi-Select + Mode).
- `aib-github clone/pull/push` verwendet OAuth-Token.

### 3.3 Rechte/Policy
- `read`: clone/pull erlaubt, push im Tool blockiert.
- `write`: push erlaubt.
- Hinweis: OAuth-Scopes sind grob; Produktpolicy erzwingt Read/Write-Verhalten im Tool.

## 4. API/Contract Aenderungen (entscheidungsvollstaendig)

## 4.1 Neue Contracts in `src/shared/contracts.ts`
- `GitHubOAuthStartResult`
  - `deviceCode`, `userCode`, `verificationUri`, `expiresIn`, `interval`
- `GitHubOAuthPollResult`
  - `{ status: 'pending' | 'authorized' | 'expired' | 'denied', connected?: boolean }`
- `GitHubOAuthConnectionStatus`
  - `connected`, `scope`, `tokenType`, `expiresAt?`, `login?`
- Repo-Binding Types bleiben bestehen.

## 4.2 IPC-Kanaele (neu/ersetzt)
- Entfernen/Deprecate:
  - `github.connect.init`
  - `github.installations.list`
  - `github.auth.tokenForRepo` (Semantik anpassen)
- Neu:
  - `github.oauth.start`
  - `github.oauth.poll`
  - `github.oauth.cancel`
  - `github.connect.status` (OAuth-Status)
  - `github.repos.list` (ohne installationId)
  - `github.auth.tokenForRepo` (liefert OAuth-Token aus Verbindung)

## 4.3 CLI-Kommandos (final)
- `aib-github login`
- `aib-github status`
- `aib-github repos`
- `aib-github select`
- `aib-github bindings`
- `aib-github clone --repo owner/repo --dest <path>`
- `aib-github pull --repo owner/repo --cwd <path>`
- `aib-github push --repo owner/repo --cwd <path> ...`

`connect`/`installations` werden entfernt oder als Legacy-Hinweis markiert.

## 5. Persistenz-Migration

Neue Migration `0007_github_oauth.sql`:
- `github_oauth_connections`:
  - `provider` (PK, 'github')
  - `access_token_ref`
  - `token_type`
  - `scope`
  - `expires_at` (nullable)
  - `created_at`, `updated_at`
- Optional: `github_oauth_sessions` fuer laufende device flows (kann auch in-memory bleiben; fuer MVP in-memory ausreichend).

Bestehende Tabellen:
- `github_connections`, `github_installations` bleiben zunaechst bestehen fuer Rueckwaertskompatibilitaet, aber werden nicht mehr genutzt.
- `workspace_repo_bindings` bleibt unveraendert (installationId wird in OAuth-Mode nicht benoetigt; kurzfristig nullable machen oder semantisch ignorieren).

Entscheidung:
- `workspace_repo_bindings.installation_id` in Migration 0007 zu nullable migrieren.
- Bei OAuth-bindings wird `installation_id = 0` gesetzt oder `NULL` (bevorzugt `NULL`).

## 6. Backend-Arbeitspakete

### Paket A: OAuth Client + Module Refactor
- Datei: `src/main/backend/services/github.module.ts`
- Neue Methoden:
  - `oauthStart()`
  - `oauthPoll(deviceCode)`
  - `oauthCancel(deviceCode)`
  - `connectionStatus()`
  - `listRepos()`
  - `tokenForRepo(...)`
- HTTP-Endpunkte:
  - Device Code + Access Token
  - User API zur Login-Ermittlung (`/user`)

### Paket B: Repo-Liste fuer User-Token
- `GET /user/repos?affiliation=owner,collaborator,organization_member&per_page=100`
- Pagination fuer >100 Repos (Link header).

### Paket C: Secret Storage
- Access token in `SecretStore` speichern.
- Keine Tokens in Logs.
- Redaction beibehalten.

### Paket D: IPC + Validatoren
- `register-ipc.ts` um OAuth-Payload-Validatoren erweitern.
- Alte `connect.init` Route deaktivieren oder auf aussagekraeftigen Fehler "legacy flow removed" setzen.

## 7. CLI-Arbeitspakete

### Paket E: Login UX
- `aib-github login`:
  1. `oauth.start` aufrufen
  2. User-Code/URL anzeigen
  3. Polling im Intervall
  4. Bei Erfolg "connected as <login>"

### Paket F: Repos/Select
- `repos` ohne installationId aufrufen.
- `select` unveraendert im UX, Datenquelle auf OAuth umstellen.

### Paket G: Git Ops
- `clone/pull/push` nutzen `tokenForRepo`.
- `push`-Block bei `read` bleibt.

## 8. Aufwandsschaetzung

Gesamt: **mittel (ca. 1.5 bis 3 Arbeitstage)**, wenn keine unerwarteten GitHub-Scope-Probleme auftauchen.

- Backend OAuth + IPC + Migration: 0.75-1.25 Tage
- CLI Login + Anpassungen: 0.5-1 Tag
- Tests + Bugfixing + Doku: 0.25-0.75 Tage

Risikoaufschlag:
- Falls Scope/Repo-API edge cases bei privaten Org-Repos auftreten: +0.5 Tage.

## 9. Tests (Muss)

1. Unit
- OAuth poll-state transitions (`authorization_pending`, `slow_down`, `expired_token`, `access_denied`)
- Push-Policy bei `read` bleibt blockiert.

2. Integration
- OAuth start/poll happy path (API stub).
- Repos listing + pagination.

3. Contract
- Neue `github.oauth.*` kanaele in contract tests.

4. E2E (manuell)
- `aib-github login` ohne App-Creds
- Repo auswählen
- clone + pull + push (push nur bei write)

## 10. Rollout-Strategie

1. OAuth parallel einbauen.
2. Legacy `connect` als deprecate belassen (kurz), dann entfernen.
3. Quickstart auf `login` umstellen.

## 11. Offene Entscheidungen fuer Session-Start

1. OAuth App Client Secret handling:
- Option A (empfohlen): im Host hinterlegt, nicht im Container.
- Option B: Public client ohne secret (nur wenn GitHub-App-Konfiguration dies sauber erlaubt).

2. `workspace_repo_bindings.installation_id`:
- Entscheidung: nullable migration und OAuth nicht mehr von Installation abhaengig machen.

## 12. Konkrete Startreihenfolge naechste Session

1. Migration 0007 + Repository-Anpassungen
2. `contracts.ts` + `preload/index.ts`
3. `github.module.ts` OAuth refactor
4. `register-ipc.ts`
5. CLI `login` + Repo-Commands
6. Tests + Quickstart Update
