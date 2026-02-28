# Implementierungsplan v2 (Backend + Integration, ohne Frontend-Bau)

Stand: 2026-02-28  
Status: Historisch (abgeloest durch v3)  
Grundlagen: `spec.md`, `.docs/plans/2026-02-28-implementierungsplan-v1.md`, `design/frontend-components.md`  
Scope dieses Dokuments: Nur Backend, Runtime, Persistenz, IPC, Security, Tests und Integration mit bereits definierten React-Komponenten.

Hinweis: Der aktive Ausfuehrungsplan ist `.docs/plans/2026-02-28-implementierungsplan-v3-drift-close-port-forwarding.md`.

## 1. Zielbild v2

Das Frontend-Team liefert die UI-Komponenten und Page-Strukturen.  
Dieser Plan fokussiert auf:
- fachliche Implementierung in `main`/`preload`/shared contracts,
- stabile, typisierte Datenversorgung der Frontend-Pages,
- robuste Runtime-/Persistenz-/Security-Mechanik gemaess Spezifikation,
- verbindliche Integrationsvertraege zwischen Backend und React-Props.

Nicht Teil dieses Plans:
- visuelle Implementierung einzelner React-Komponenten,
- Styling/Design-Tokens/Layout-Entwicklung.

## 2. Leitplanken und Architektur

- TypeScript only, `strict: true`, keine `any`-Lecks in IPC-Vertraegen.
- Modularer Monolith in Electron Main:
  - `WorkspaceModule`
  - `RuntimeAdapterDockerCli`
  - `VSCodeConnector`
  - `SettingsModule`
  - `LoggingModule`
  - `MCPModule` (Phase 3)
- Preload als harte Boundary (`contextIsolation: true`, API-Whitelisting).
- SQLite als lokale Source of Truth fuer Metadaten, Settings, Logs.
- Docker CLI als Runtime-Adapter (Windows Host, Linux-Container-Policy).

## 3. Integrationsvertrag Backend <-> Frontend

Die React Pages sind definiert; das Backend liefert ausschliesslich diese Daten-/Action-Semantik:

### 3.1 WorkspacesPage

Backend liefert:
- `workspaces: Workspace[]` mit Mapping:
  - `id`, `name`, `description`, `baseImage`
  - `status` gemappt auf UI-Status (`running|stopped|error|idle`)
  - `uptime` (berechnet/optional)
  - `mcpTools` (nur secret-freie Anzeigeinformationen)
- Actions:
  - `onConnect(id)` -> `workspace.connect`
  - `onStart(id)` -> `workspace.start`
  - `onStop(id)` -> `workspace.stop`
  - `onDelete(id)` -> `workspace.delete` (inkl. Confirmation-Flow)
  - `onCreate()` -> `workspace.create`
  - `onRefresh()` -> `workspace.list`

### 3.2 SettingsPage

Backend liefert:
- `settings`:
  - `dockerStatus`
  - `vscodePath`
  - `vscodeAutoDetect`
  - `defaultBaseImage`
  - `defaultWorkspacePath`
- Actions:
  - `onUpdate(partial)` -> `settings.update`
  - `onRefreshDocker()` -> `docker.healthCheck`
  - `onDetectVscode()` -> `settings.detectVscodePath`

### 3.3 McpToolsPage (Phase 3)

Backend liefert:
- `tools: McpTool[]` (secret-frei, status/load/quota soweit verfuergbar)
- Actions:
  - `onAddTool()` -> `mcpTool.create`
  - `onToolClick(id)` -> `mcpTool.get/update`

### 3.4 Einheitliche Response-Form

Fuer alle IPC-Calls:
- Erfolg: `{ ok: true, data }`
- Fehler: `{ ok: false, error: { category, userMessage, technicalDetail?, context? } }`

Fehlerkategorien:
- `ValidationError`
- `PolicyError`
- `RuntimeError`
- `IntegrationError`
- `PersistenceError`

## 4. Lieferumfang nach Phasen (ohne UI-Bau)

## Phase 0: Foundation + Integrationsbaseline (Woche 1)

Ziele:
- sichere Electron/Preload-Basis,
- IPC-Rahmen mit Runtime-Validierung,
- SQLite + Migration Runner + Logging,
- erste integrierbare API fuer Frontend-Team.

Arbeitspakete:
1. Security Baseline in Electron Main umsetzen:
- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true` (oder dokumentierte Ausnahme inkl. Grund)
- Navigation-/Window-Open-Restriktionen
2. Shared IPC Contracts + DTOs einziehen (zentraler Typ-Ort).
3. IPC Dispatcher mit Validierung (z. B. Zod) und einheitlicher Fehlerabbildung.
4. DB Layer:
- `0001_init.sql`
- Migration Runner beim App-Start
- Repositories fuer `workspaces`, `settings`, `app_logs`, `workspace_logs`
5. LoggingModule:
- strukturierte JSON-Logs in SQLite
- Redaction-Layer
- Retention-Job (30 Tage)
6. Minimal integrierbare Endpunkte bereitstellen:
- `workspace.list`
- `settings.get`
- `docker.healthCheck`

Abnahme:
- Frontend kann echte Daten in `WorkspacesPage`/`SettingsPage` rendern.
- Migrationen laufen reproduzierbar.
- Typecheck + Build + bestehende Tests gruen.

## Phase 1: Workspace Lifecycle + harte Safety (Woche 2-4)

Ziele:
- vollstaendiger Workspace-Flow im Backend,
- robuste Docker-CLI-Abstraktion,
- sichere Delete- und Policy-Regeln.

Arbeitspakete:
1. `RuntimeAdapterDockerCli`:
- Docker Preflight (`docker version/info`)
- `image inspect` fuer Linux-only Policy
- Container: create/start/stop/rm
- Volume: create/rm
- strukturierte Fehler aus Exitcode + stderr/stdout
2. `WorkspaceModule` Use Cases:
- `Create`: Validierung, Policy, optional Import-Copy, Persistenz
- `Start`: Runtime-Check, Statusupdate, Logging
- `Stop`: Statusupdate, Logging
- `Delete`: exakte Namensbestaetigung, Container+Volume cleanup, Teilfehler transparent
3. Preload API fuer Workspace-Aktionen freischalten (nur whitelisted Calls).
4. Read-Model fuer `WorkspacesPage` stabilisieren:
- Statusmapping
- optionale Derived Fields (`uptime`)

Abnahme:
- E2E `Create -> Start -> Stop -> Delete` laeuft via IPC.
- Delete ohne exakte Namensbestaetigung wird blockiert.
- Windows-Container-Images werden mit klarer Fehlermeldung abgewiesen.

## Phase 2: VSCode Server + Connect Integration (Woche 5-7)

Ziele:
- zentraler VSCode-Server-Mechanismus,
- expliziter `Connect`-Schritt,
- Settings-seitige VSCode-Diagnostik.

Arbeitspakete:
1. VSCode-Server Asset/Volume Management:
- server binaries hostseitig bereitstellen
- zentrales Docker-Volume fuer Wiederverwendung
2. Workspace-Startlogik erweitern:
- Mount des zentralen VSCode-Volumes
- Serverstart ueber Entry/Command-Pfad
3. `VSCodeConnector`:
- Auto-Detect VSCode Path (Windows)
- manueller Override
- Start neuer lokaler VSCode-Instanz fuer Remote-Ziel
4. IPC-Endpunkte:
- `workspace.connect`
- `settings.detectVscodePath`
- `settings.update/get` Erweiterungen
5. Connect-Semantik absichern:
- Connect-Fehler aendern Workspace-Status nicht implizit.

Abnahme:
- E2E `Start -> Connect` erfolgreich.
- Fehlerfall ist sichtbar, aber statusstabil.
- SettingsPage kann Path/Detect/Refresh vollstaendig bedienen.

## Phase 3: MCP Wrapper + SecretStore Integration (Woche 8-10)

Ziele:
- secret-basierte MCP-Tools nur ueber Wrapper-Container,
- Secret-Werte nie im Workspace oder UI persistiert.

Arbeitspakete:
1. `SecretStore` Adapter fuer Windows Credential Manager/DPAPI.
2. `MCPModule`:
- Tool CRUD
- secret-freie Projektionsmodelle fuer Workspaces/UI
3. Wrapper-Container Lifecycle:
- create/start/health/restart (manuell)
4. IPC-Endpunkte:
- `mcpTool.list/create/update/delete`
- `secret.set/delete/getRef` (nur Referenzen/Status an UI)
5. Leak-Prevention:
- Redaction in Logs/Errors
- DB-Schema und Response-Modelle ohne Klartext-Secrets.

Abnahme:
- MCP-Tools koennen konfiguriert und genutzt werden, ohne Secret-Leaks.
- McpToolsPage erhaelt nur erlaubte, secret-freie Daten.

## 5. Teststrategie (Backend + Integration)

Pro Phase verbindlich:
1. Unit-Tests:
- Validatoren
- Policy Guards
- Error Mapper
2. Integrationstests:
- Docker CLI Adapter (inkl. Parsing/Exitcode-Mapping)
- VSCode Path Detection/Command-Building
- SecretStore Adapter
3. E2E-Tests:
- Phase 1: Workspace lifecycle
- Phase 2: Start + Connect
- Phase 3: MCP + Secret flows
4. Contract-Tests:
- IPC request/response gegen zentrale DTO-Schemas
- UI-Props-Readmodels (Workspaces/Settings/MCP) auf Feldvollstaendigkeit

CI-Gate:
- `npm run typecheck`
- `npm run build`
- `npm run test`

## 6. Reihenfolge und Team-Schnittstellen

Empfohlene Reihenfolge:
1. Sicherheits- und IPC-Basis (Phase 0) abschliessen.
2. Workspace Lifecycle (Phase 1) vertikal liefern.
3. Danach VSCode Connect (Phase 2), dann MCP/Secrets (Phase 3).

Synchronisationspunkte mit Frontend-Team:
1. Nach Phase 0:
- Contracts fuer `workspace.list`, `settings.get`, `docker.healthCheck` einfrieren.
2. Nach Phase 1:
- WorkspacesPage Actions/Statusfelder finalisieren.
3. Nach Phase 2:
- SettingsPage Connect-/Detect-Fehlerbilder final abstimmen.
4. Nach Phase 3:
- McpToolsPage Datenmodell final.

## 7. Konkrete Differenz zu v1-Plan

Aus v1 entfernt:
- alle Arbeitspakete fuer UI-Komponentenbau, Seitenaufbau und Styling.

In v2 neu/geschaerft:
- expliziter Integrationsvertrag pro existierender Page-Komponente,
- Contract-Tests zwischen IPC und UI-Props-Readmodels,
- feste Synchronisationspunkte mit dem Frontend-Team.

## 8. Definition of Done (v2)

Ein Arbeitspaket gilt als abgeschlossen, wenn:
1. Fachlogik und Sicherheitsregeln gemaess `spec.md` umgesetzt sind.
2. IPC-Contract stabil, validiert und typisiert ist.
3. Frontend kann den jeweiligen Flow ohne Mock-Daten ueber echte IPC-Daten fahren.
4. Fehlerbild ist handlungsorientiert im UI und technisch nachvollziehbar im Log.
5. Keine Secret-Leaks in DB, Logs, IPC oder Workspace-Konfiguration.
6. `npm run typecheck`, `npm run build`, `npm run test` erfolgreich.
