# Implementierungsplan v1 (Stack-spezifisch)

Stand: 2026-02-28  
Grundlage: `spec.md`  
Stack: Electron + Vite + React + TypeScript, SQLite, Docker CLI  
Plattform: Windows only (Docker Desktop + WSL2 only)

## Verbindliche Entwicklungsrichtlinie: TypeScript only + Type Safety

- Der gesamte produktive Code wird in TypeScript entwickelt (`src/main`, `src/preload`, `src/renderer`).
- JavaScript-Dateien im App-Quellcode sind nicht Teil von v1 (ausgenommen Tooling-Konfiguration oder Drittanbieter-Code).
- `tsconfig` laeuft im strikten Modus (`strict: true`) und wird nicht abgeschwaecht.
- Grenzstellen (IPC, Docker-CLI, Dateisystem, externe Prozesse) muessen Laufzeitvalidierung und anschliessend klare Typabbildung haben.
- Jeder Meilenstein ist nur dann "done", wenn Type-Checks fehlerfrei durchlaufen.

## Tooling-Baseline (verbindlich)

- Build- und Dev-Orchestrierung: `electron-vite`.
- Renderer-Bundling: `vite` mit React-Plugin.
- Standard-Skripte: `npm run dev`, `npm run build`, `npm run preview`, `npm run typecheck`.
- CI-Gate pro Merge: `npm run typecheck && npm run build && npm run test`.

## 1. Ziel und Umsetzungsprinzip

Dieses Dokument beschreibt die konkrete Umsetzung von Agent in a Box v1 als modularen Monolithen:
- Electron Main (Node.js) als Orchestrierungsschicht fuer Runtime, Persistenz und Integrationen.
- React Renderer fuer die UI mit klar getrenntem Zugriff ueber Preload/IPC.
- SQLite fuer lokale Metadaten, Settings und strukturierte Logs.
- Docker CLI als Runtime-Adapter.

Leitprinzip:
- schnell lieferbar in v1,
- klare Modulgrenzen fuer spaetere Erweiterbarkeit,
- sicheres Fehler- und Sicherheitsverhalten gemaess Spezifikation,
- kompromisslose Type Safety in allen Modulen.

## 2. Architektur auf Basis des Stacks

## 2.1 Electron Main (Node.js/TypeScript)

Verantwortung:
- Lebenszyklus-Orchestrierung fuer Workspaces.
- Docker CLI Aufrufe ueber `child_process.spawn`.
- Settings, Logging, Persistenz und SecretStore-Integration.
- Typisierte IPC-Handler fuer den Renderer.

Module:
- `WorkspaceModule`
- `RuntimeAdapterDockerCli` (`ContainerRuntime`)
- `VSCodeConnector` (`IDEConnector`)
- `SettingsModule`
- `LoggingModule`
- `MCPModule` (Phase 3)

## 2.2 Electron Preload

Verantwortung:
- Exponiert nur whitelisted API nach `window.appApi`.
- Trennt untrusted UI strikt von Node/Systemfaehigkeiten.
- Enthaelt Runtime-Validierung von IPC Payloads.

## 2.3 React Renderer

Verantwortung:
- Ansichten `Workspaces`, `MCP Tools`, `Settings`.
- UI State und Request State (z. B. via React Query).
- Anzeigen handlungsorientierter Fehlermeldungen.

## 2.4 Persistenz (SQLite)

Verantwortung:
- Workspace-Metadaten, Settings, Logs und spaeter MCP-Konfigurationen.
- Migrationen beim App-Start.
- Strukturierte Schreib-/Lesezugriffe via Repository-Layer.

## 2.5 Runtime (Docker CLI)

Verantwortung:
- Container/Volume/Image-Operationen.
- Linux-only Policy Enforcement.
- Strukturierte Fehlerabbildung aus Exit Code + stderr/stdout.

## 2.6 Electron Security Baseline (verbindlich)

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true` (nur mit dokumentierter Ausnahme abschaltbar)
- `enableRemoteModule: false`
- Navigation und Window-Open auf erlaubte Ziele begrenzen
- Renderer-CSP definieren (`default-src 'self'`; Ausnahmen explizit und minimal)

## 3. Repository-Struktur

```text
src/
  main/
    index.ts
    ipc/handlers/
    modules/
      workspace/
      runtime/docker-cli/
      vscode/
      settings/
      logging/
      mcp/              (Phase 3)
    db/
      migrations/
      repositories/
    errors/
  preload/
    index.ts
  renderer/
    index.html
    src/
      App.tsx
      pages/
        Workspaces.tsx
        McpTools.tsx
        Settings.tsx
      components/
      hooks/api/
      state/
shared/
  ipc/
    contracts.ts
    dto.ts
resources/
  vscode-server/
  templates/
```

## 4. Datenmodell (SQLite)

## 4.1 Tabellen

`workspaces`
- `id` (PK)
- `name` (unique, required)
- `description`
- `base_image` (required)
- `ports_json`
- `env_json`
- `startup_command`
- `container_name`
- `volume_name`
- `status` (`stopped|running|error`)
- `created_at`, `updated_at`

`settings`
- `key` (PK)
- `value_json`

`app_logs`
- `id` (PK)
- `timestamp`
- `category`
- `level`
- `context_json`
- `message`

`workspace_logs`
- `id` (PK)
- `workspace_id` (FK)
- `timestamp`
- `category`
- `context_json`
- `message`

`mcp_tools` (Phase 3)
- `id` (PK)
- `name`
- `type`
- `config_json`
- `secret_refs_json`
- `enabled`

## 4.2 Migrations

- Initialschema in `db/migrations/0001_init.sql`.
- Versionierte Migrationen bei jedem Schema-Change.
- Startup-Check: offene Migrationen blockieren nicht stillschweigend, sondern liefern sichtbaren Fehler.

## 5. Fehler- und Logging-Architektur

## 5.1 Fehlerkategorien

Fehler werden zentral in diese Kategorien gemappt:
- `ValidationError`
- `PolicyError`
- `RuntimeError`
- `IntegrationError`
- `PersistenceError`

## 5.2 Fehlermodell

Jeder fehlerhafte Use Case gibt ein einheitliches Objekt zurueck:
- `category`
- `userMessage` (klar, handlungsorientiert)
- `technicalDetail` (fuer Logs)
- `context` (strukturierter Kontext)

## 5.3 Logging

- JSON-strukturiertes Logging in SQLite (v1-Standard). Optionaler Dateiexport nur fuer Support-Zwecke.
- Zwei Ebenen: App-Log und Workspace-Log.
- Retention: 30 Tage (taeglicher Cleanup-Job bei App-Start + zyklisch).
- Redaction-Layer fuer sensible Felder (insb. Secrets, Tokens, Header).

## 6. IPC/API-Vertraege

Renderer -> Main:
- `workspace.list()`
- `workspace.create(payload)`
- `workspace.start(workspaceId)`
- `workspace.stop(workspaceId)`
- `workspace.delete(workspaceId, confirmationName)`
- `workspace.connect(workspaceId)`
- `settings.get()`
- `settings.update(payload)`
- `docker.healthCheck()`
- `mcpTool.list/create/update/delete` (Phase 3)
- `secret.set/delete/getRef` (nur Ref/Status an UI)

Anforderungen:
- Zod/Schema-Validierung fuer jedes IPC Payload.
- Einheitliche Erfolgs- und Fehlerstruktur fuer alle Endpunkte.
- Kein `any` in oeffentlichen API-Vertraegen; stattdessen explizite DTO- und Error-Typen.
- Shared Typen liegen zentral in `src/shared/ipc/*` und werden von Main, Preload und Renderer wiederverwendet.

## 7. Delivery-Plan in Phasen

## Phase 0: Foundation (Woche 1)

Ziele:
- Build-Setup fuer Electron + Vite + React.
- Preload/IPC Basisschicht.
- SQLite Init + Migration Runner.
- Logging-Basis inklusive Retention-Mechanik.
- Globales Error Mapping.

Arbeitspakete:
1. Projektstruktur + Tooling finalisieren.
2. DB Layer + Migrationskomponente bauen.
3. LoggingModule + Kategorien + Formatter.
4. IPC Framework + Request Validation.
5. Basis UI Navigation (Workspaces/MCP/Settings Skeleton).

Abnahme:
- App startet lokal stabil.
- Health-Endpunkt via IPC erreichbar.
- Migrationen laufen reproduzierbar.
- Logs werden erzeugt und Altlogs bereinigt.
- Type-Check ist fehlerfrei.

## Phase 1: Docker Workspace Infrastructure (Woche 2-4)

Ziele:
- Workspace erstellen, starten, stoppen, loeschen.
- Safety-Delete mit exakter Namensbestaetigung.
- SQLite-Persistenz vollstaendig integriert.

Arbeitspakete Backend:
1. `RuntimeAdapterDockerCli` implementieren:
- `docker version/info` Check.
- `image inspect` fuer Policy-Pruefung.
- `container create/start/stop/rm`.
- `volume create/rm`.
2. `WorkspaceModule` Use Cases:
- `Create`: Validierung, Policy, optional Import-Copy, Persistenz.
- `Start`: Runtime-Check, Start, Statusupdate, Logging.
- `Stop`: Stop, Statusupdate, Logging.
- `Delete`: confirmation check, Container+Volume remove, Metadaten delete, Teilfehler-Reporting.
3. Repository-Layer fuer Workspaces fertigstellen.

Arbeitspakete UI:
1. Workspace-Liste mit Status und Aktionen.
2. Create-Dialog mit Pflicht/Optionalfeldern.
3. Delete-Dialog mit exakter Namenseingabe.
4. Error-Banner/Toasts nach Kategorie.

Tests:
1. Unit: Validatoren, Policy, Fehler-Mapping.
2. Integration: Docker CLI Wrapper Parsing.
3. E2E: `Create -> Start -> Stop -> Delete`.
4. Type Tests/Compile Checks: keine Type-Fehler im Workspace-Scope.

Abnahme:
- Entspricht den Done Criteria fuer Phase 1 aus `spec.md`.

## Phase 2: VSCode Server + Connect (Woche 5-7)

Ziele:
- Zentraler VSCode-Server in persistentem Docker-Volume.
- `Connect` als separater expliziter Schritt.

Arbeitspakete Backend:
1. VSCode-Server-Asset Management:
- passende Server-Binaries hostseitig laden,
- in zentrales Docker-Volume schreiben.
2. Workspace Runtime anpassen:
- zentrales Volume nach `/opt/vscode-server` mounten.
- Entrypoint/Startkommando fuer Serverstart nutzen.
3. `VSCodeConnector` implementieren:
- Auto-Detect VSCode Pfad auf Windows.
- manueller Override via Settings.
- neue lokale VSCode Instanz mit Remote-Ziel starten.

Arbeitspakete UI:
1. Connect-Aktion in Workspace-Karte.
2. Settings-Feld fuer VSCode Path + Diagnoseanzeige.
3. Fehlerdarstellung: Connect-Fehler ohne impliziten Statuswechsel.

Tests:
1. Integration: VSCode path detection + command generation.
2. E2E: `Start -> Connect`.
3. Negativtest: Connect failure laesst Workspace-Status unveraendert.
4. Type Tests/Compile Checks: keine Type-Regressionen in Connector- und IPC-Typen.

Abnahme:
- Entspricht den Done Criteria fuer Phase 2 aus `spec.md`.

## Phase 3: MCP Wrapper + SecretStore (Woche 8-10)

Ziele:
- Secret-basierte MCP-Tools nur ueber separaten Wrapper-Container.
- Secrets im Windows Secret Store (Credential Manager/DPAPI).
- Workspaces sehen nur secret-freie MCP-Konfigurationen.

Arbeitspakete Backend:
1. `SecretStore` Adapter fuer Windows implementieren.
2. `MCPModule` fuer Tool-Lifecycle und Konfigurationsprojektion.
3. MCP Wrapper Container Lifecycle (create/start/health/restart manuell).
4. Redaction und Leak-Prevention in Logs und Fehlerpfaden.

Arbeitspakete UI:
1. MCP-Tools Liste + Add/Edit Dialoge.
2. Secret-Referenz-Workflows (nie Klartext-Roundtrip nach UI persistieren).
3. Clipboard Copy fuer secret-freie Konfiguration.

Tests:
1. Integration: SecretStore Adapter + MCP config projection.
2. E2E: Secret-basiertes MCP-Tool konfigurieren und im Workspace nutzen.
3. Security Tests: keine Secret-Leaks in Logs, Workspace-Config oder DB Feldern.
4. Type Tests/Compile Checks: keine Type-Fehler in Secret- und MCP-Datenmodellen.

Abnahme:
- Entspricht den Done Criteria fuer Phase 3 aus `spec.md`.

## 8. Sicherheits- und Policy-Umsetzung

Pflichtregeln:
- Nur Linux-basierte Docker-Images zulassen.
- Delete nur mit exakter Namensbestaetigung.
- Keine Bind-Mounts lokaler Projektordner in v1.
- Keine Auto-Retry oder stillen Recovery-Pfade.
- Keine Secret-Werte in UI-State-Persistenz, Logs oder Workspace-Configs.

Technische Kontrollen:
- zentrale `ImagePolicyService` Pruefung vor `Create`.
- zentrale `DeletionSafetyGuard`.
- zentraler `SecretRedactor` im Logging.

## 9. Risiken und Gegenmassnahmen

1. Docker/WSL2 nicht verfuegbar oder instabil:
- Preflight Checks und klare Recovery-Hinweise in Settings.

2. Unterschiedliche VSCode Installationspfade:
- gestufte Auto-Detection + verpflichtender manueller Override.

3. Fragile CLI-Output-Parser:
- parserarm designen, Exit Codes priorisieren, robuste Fehler-Mappings.

4. Secret-Leakage durch Debug-Ausgaben:
- harte Redaction, dedizierte Security-Tests, Code Review Gate.

## 10. Umsetzungsreihenfolge und Go/No-Go Gates

Reihenfolge:
1. Phase 0 komplett stabilisieren.
2. Phase 1 vertikal liefern (Use Case fuer Use Case inkl. Tests).
3. Phase 2 nur auf stabiler Workspace-Basis starten.
4. Phase 3 mit Security-Gate vor Abschluss.

Go/No-Go Gate je Phase:
- `Feature`: funktional umgesetzt gemaess Spezifikation.
- `E2E`: End-to-End flow nachweisbar.
- `Non-functional`: Fehlerbild, Logging, Sicherheitsanforderungen erfuellt.

## 11. Definition of Done (projektweit)

Ein Arbeitspaket ist erst abgeschlossen, wenn:
- Akzeptanzkriterien fachlich erfuellt sind.
- Unit/Integration/E2E fuer den Scope vorliegen.
- Fehlerfaelle sichtbar und nachvollziehbar sind.
- Logging und Dokumentation aktualisiert sind.
- Keine offenen Secret/Sicherheitsverstosse bestehen.
- `npm run typecheck` (oder aequivalenter CI-Type-Check) ist fehlerfrei.

## 12. Repository-Hygiene (`.gitignore`)

Ziel:
- Reproduzierbare Builds und saubere Commits ohne lokale Artefakte.

Regeln:
- Keine Build-Artefakte (`dist*`, `out/`, `.vite/`) einchecken.
- Keine Abhaengigkeiten (`node_modules/`) einchecken.
- Keine lokalen Runtime-Daten (`*.db`, `*.sqlite*`, `tmp/`, `temp/`) einchecken.
- Keine Logdateien (`*.log`) einchecken.
- Keine Secret-Dateien (`.env*`, ausser `.env.example`) einchecken.
- Editor-/OS-Artefakte ignorieren (`.idea/`, `.DS_Store`, `Thumbs.db`, etc.).

Gate:
- Vor Merge pruefen, dass `git status` keine ignorierbaren Artefakte mehr als tracked Dateien enthaelt.
