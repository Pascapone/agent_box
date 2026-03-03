---
id: core-product-spec
title: Agent in a Box Core Product Specification
status: active
owner: platform-team
created: 2026-02-28
updated: 2026-02-28
version: 1.0.0
scope: core
tags:
  - product
  - architecture
  - docker
  - workspace
  - vscode
parents: []
children:
  - tray-first
  - window-layout-management
  - github-cli-repo-access
depends_on: []
used_by:
  - window-layout-management
  - github-cli-repo-access
index: specs/index.md
---

# Agent in a Box Core Product Specification

## 1. Kontext

Agent in a Box ist eine lokale Desktop-App fuer Entwickler, die isolierte Coding-Workspaces auf Docker-Basis verwaltet. Die Workspaces laufen mit hoher Autonomie (inkl. Root-Rechten im Container), waehrend risikoarme Nutzung durch klare Grenzen, Sicherheitsregeln und nachvollziehbares Fehlerverhalten ermoeglicht wird.

## 2. Ziele

- Schnelles Erstellen und Verwalten von Workspace-Containern
- Reproduzierbare Verbindung zu VSCode Remote
- Reproduzierbare Verbindung zu einer interaktiven Workspace-Shell (PowerShell-Start + Container-Shell)
- Saubere Trennung sensibler MCP-Secrets vom Workspace

## 3. Nicht-Ziele

- Kein macOS-/Linux-Support in v1
- Keine Live-Bind-Mounts lokaler Projektordner in Workspaces
- Keine Auto-Retry- oder Recovery-Mechanismen
- Keine verteilte/remote Logging-Infrastruktur

## 4. Glossar

| Begriff | Definition |
|---------|------------|
| Workspace | Isolierter Docker-Container mit zugehoerigem Volume fuer Entwicklung |
| Connect | VSCode Remote-Verbindung zu einem Workspace-Container |
| Connect Shell | Interaktive Shell-Verbindung zu einem Workspace-Container |
| MCP | Model Context Protocol - Tool-Integration fuer AI-Assistenten |
| Secret Store | Windows Credential Manager / DPAPI fuer sichere Secret-Speicherung |
| idle | Workspace erstellt aber nie gestartet, oder nach Clean-Stop |

## 5. Anforderungen

### R1 - Plattform und Runtime

- Plattform: Windows only
- App-Stack: Electron + Vite + React + TypeScript
- Container-Runtime: Docker Desktop mit WSL2 only
- Container-Typ: Linux-basierte Images erlaubt, Windows-Container nicht erlaubt

### R2 - Electron Security

- `contextIsolation: true` und `nodeIntegration: false` sind verpflichtend
- `sandbox: false` ist in v1 eine bewusst dokumentierte Ausnahme
- Die Ausnahme ist auf den aktuellen Architekturstand begrenzt

### R3 - TypeScript und Type Safety

- Gesamter produktiver App-Code in TypeScript (`main`, `preload`, `renderer`)
- JavaScript im `src/`-Bereich nicht zulaessig
- `strict`-TypeScript ist Pflicht
- Grenzstellen (IPC, Docker-CLI-Output, Dateisystem) mit Laufzeitvalidierung

### R4 - Workspace-Modell

Pflichtfelder:
- `name`
- `base image`

Optionale Felder:
- `ports`
- `environment variables`
- `startup command`

Default-Verhalten:
- Neue Workspaces erhalten `HOST=0.0.0.0` und `HOSTNAME=0.0.0.0`, falls nicht explizit gesetzt

### R5 - Port-Management

- Port-Mappings als Host<->Container Mapping verwaltet
- Kollisionspruefung gegen konfigurierte Workspace-Ports und lokal belegte Host-Ports
- Nicht verfuegbare Ports blockieren `Create` mit handlungsorientierter Fehlermeldung

### R6 - Files und Volumes

- Lokaler Ordner-Support nur als einmaliger Import/Copy beim Erstellen
- Kein Live-Bind-Mount in v1
- Volumes sind exakt einem Workspace zugeordnet
- Beim Loeschen werden Container und Volume geloescht

### R7 - Statusmodell

Zustaende:
- `stopped`: Container existiert aber laeuft nicht
- `running`: Container laeuft aktiv
- `error`: Letzte Operation schlug fehl oder Container abgestuerzt
- `idle`: Initialzustand nach Erstellung oder nach sauberem Herunterfahren

### R8 - Kernaktionen

- `Start`: non-destruktiv
- `Stop`: non-destruktiv
- `Delete`: destruktiv, nur mit exakter Workspace-Namensbestaetigung
- `Connect`: separater Schritt nach `Start`; oeffnet neue lokale VSCode-Instanz
- `Connect Shell`: separater Schritt nach `Start`; oeffnet neue lokale PowerShell mit Container-Shell

### R9 - Create-Flow

1. Eingabe validieren (`name`, `base image`)
2. Image pruefen; falls nicht vorhanden, automatisch pullen
3. Linux-Policy pruefen
4. Container + Volume anlegen
5. Optionalen lokalen Ordner einmalig kopieren
6. Metadaten in SQLite persistieren
7. Workspace automatisch starten

### R10 - Delete-Flow

1. Exakte Namensbestaetigung pruefen
2. Container + Volume loeschen
3. Metadaten entfernen
4. Teilfehler transparent ausweisen und loggen

### R11 - Architektur-Kerninterfaces

- `ContainerRuntime` (v1: Docker Desktop WSL2)
- `IDEConnector` (v1: VSCode)
- `ShellConnector` (v1: Windows PowerShell Launcher)
- `SecretStore` (v1: Windows Credential Manager / DPAPI)

### R12 - Hauptmodule

- `WorkspaceModule`: Use Cases Create, Start, Stop, Delete, Connect, ConnectShell
- `RuntimeAdapter`: Docker-Operationen auf Container/Volume/Image-Ebene
- `VSCodeConnector`: Auto-Detection des VSCode-Pfads, optionaler Override
- `SettingsModule`: Defaults und System-Settings, Docker-Status
- `LoggingModule`: App-Log + Workspace-Logs, 30 Tage Retention
- `MCPModule`: MCP-Wrapper-Container, Secret-Trennung

### R13 - Fehlerbehandlung

Fehlerkategorien:
- `ValidationError`
- `PolicyError`
- `RuntimeError`
- `IntegrationError`
- `PersistenceError`

Leitlinien:
- Klare und handlungsorientierte UI-Fehlermeldungen
- Technische Details in Logs
- Keine Auto-Retry/Recovery in v1

### R14 - Persistenz

- Workspace-Metadaten in lokaler SQLite-Datenbank
- Persistiert Identitaet, Konfiguration, Status, Runtime-Referenzen

### R15 - Image-Policy

- Erlaubt: Linux-basierte Docker-Images
- Nicht erlaubt: Windows-Container-Images
- Fehlende Images werden automatisch nachgeladen
- Ungueltige Referenzen liefern handlungsorientierte Fehlermeldung

### R16 - VSCode Remote Verbindung

- VSCode Remote-Verbindung erfolgt via `attached-container` Strategie
- Keine manuelle Server-Installation im Volume erforderlich
- App oeffnet VSCode-Instanz mit vorkonfigurierter Remote-URI

- Secret-basierte MCP-Tools laufen nicht direkt im Workspace
- Separater lokaler MCP-Wrapper-Container (v1 implementiert)
- Secrets persistent in Windows Credential Manager / verschluesseltem Store
- Workspaces erhalten nur secret-freie MCP-Konfigurationen

### R18 - UI-Struktur

Navigation (Sidebar):
- Workspaces
- MCP Tools
- Settings

Workspaces-Ansicht:
- Scrollbare Liste mit Name, Beschreibung, Status
- Aktionen: Connect, Connect Shell, Start, Stop, Delete
- CTA fuer Create Workspace

Settings-Ansicht:
- Docker Engine Status + Refresh
- Default Base Image
- Default Workspace Path
- VSCode Path (Auto-Detect + Override)

## 6. Akzeptanzkriterien

### Phase 1

- AC1: Workspace CRUD/Lifecycle inkl. Safety-Delete und SQLite funktioniert
- AC2: Erstellen -> Starten -> Stoppen -> Loeschen vollstaendig in UI
- AC3: Verstaendliche Fehlerbilder bei Docker/Image-Problemen
- AC4: Logs nachvollziehbar
- AC5: Type-Checks fehlerfrei

### Phase 2 (VSCode Integration)

- AC6: VSCode Remote-Verbindung via `attached-container` funktioniert stabil
- AC7: Start -> Connect oeffnet neue VSCode-Instanz und verbindet erfolgreich
- AC8: Connect-Fehler beeinflussen Containerstatus nicht
- AC9: Type-Checks fehlerfrei

### Phase 3 (MCP & Security)

- AC10: MCP-Wrapper-Container + SecretStore-Integration aktiv
- AC11: Secret-basiertes MCP-Tool konfigurieren und ueber Wrapper nutzen
- AC12: Keine Secret-Leaks in Workspace oder Logs
- AC13: Type-Checks fehlerfrei

## 7. Schnittstellen und Vertraege

### 7.1 IPC-Kanaele

- `workspace.list`, `workspace.create`, `workspace.start`, `workspace.stop`, `workspace.delete`
- `workspace.connect`, `workspace.connectShell`, `workspace.portAvailability`
- `settings.get`, `settings.update`, `settings.detectVscodePath`
- `docker.healthCheck`
- `mcpTool.list`, `mcpTool.create`, `mcpTool.update`, `mcpTool.delete`
- `secret.set`, `secret.delete`, `secret.getRef`

### 7.2 Result-Typ

```typescript
type IpcResult<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload }
```

## 8. Datenmodell und Zustaende

### 8.1 Workspace

```typescript
interface Workspace {
  id: string
  name: string
  description?: string
  baseImage: string
  status: 'running' | 'stopped' | 'error' | 'idle'
  uptime?: string
  mcpTools?: string[]
  ports?: WorkspacePortMapping[]
}
```

### 8.2 Statusuebergaenge

- `idle` --(Start)--> `running`
- `stopped` --(Start)--> `running`
- `running` --(Stop)--> `stopped`
- Jeder Status --(Fehler)--> `error`

## 9. Constraints

- Windows-only in v1
- Docker Desktop mit WSL2 erforderlich
- Keine Live-Bind-Mounts
- Keine Auto-Recovery

## 10. Risiken

- Risiko: Docker-Verfuegbarkeit nicht garantiert
  - Mitigation: Health-Check und handlungsorientierte Fehlermeldung
- Risiko: VSCode-Pfad variiert zwischen Installationen
  - Mitigation: Auto-Detect mit Override-Option
- Risiko: Secrets koennten leaken
  - Mitigation: Separater Wrapper-Container, Windows Credential Manager

## 11. Offene Punkte

- MCP-Wrapper-Architektur verfeinern
- Performance-Optimierung der Docker-Statusabfragen
