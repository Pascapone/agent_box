# Implementierungsplan v3 (Drift-Close + Port Forwarding + Spec Sync)

Stand: 2026-02-28  
Status: Aktiv (Ausfuehrungsplan)  
Grundlagen: `spec.md`, `.docs/plans/2026-02-28-implementierungsplan-v2-backend-integration.md`  
Ziel dieses Dokuments: Ist/Soll-Differenzen schliessen, Spezifikation synchronisieren und fehlende Kernfunktionen (insb. Ports, MCP/Secrets, echte Runtime-Tests) auf v1-Niveau fertigstellen.

## 1. Ausgangslage und Entscheidungen

Aktueller Stand (relevant):
- Workspace Lifecycle + Connect sind funktional lauffaehig.
- `workspace.create` startet aktuell automatisch (Auto-Start).
- VSCode Connect laeuft ohne zentrales VSCode-Server-Volume.
- MCP ist nur teilweise umgesetzt (kein echter Windows SecretStore, begrenzte Wrapper-Orchestrierung).
- Tests sind vorhanden, aber ein grosser Teil ist strukturelle Source-Validierung statt echter Runtime-Integration.

Verbindliche Entscheidungen fuer v3:
1. Spezifikation bleibt strikt leitend.
2. `Create`-Auto-Start wird als gewollte Verhaltensaenderung in Spezifikation und Contracts uebernommen.
3. Port-Forwarding wird als Kernfunktion fuer Web-App-Entwicklung umgesetzt.
4. Port-Konflikterkennung muss sowohl workspace-uebergreifend als auch gegen lokale Host-Ports erfolgen.
5. Testniveau wird auf echte Runtime-Validierung angehoben.

## 2. Spezifikations-Sync (Pflicht)

## 2.1 `spec.md` anpassen
1. Lifecycle-Sektion aktualisieren:
- `Create` erstellt und startet standardmaessig den Workspace.
- `Start` bleibt als explizite Aktion fuer gestoppte Workspaces bestehen.
2. Security-Sektion dokumentieren:
- `sandbox: false` als begruendete Ausnahme mit IPC-Bridge-Stabilitaet in dieser Architektur.
3. Port-Management als Pflichtumfang aufnehmen:
- Port-Mappings Host<->Container pro Workspace.
- Konfliktwarnungen und Blockierung bei Kollisionen.

## 2.2 Plan-Sync in `.docs/plans`
- v2-Plan als historisch markieren; v3 als neuer Ausfuehrungsplan fuer restliche Arbeiten.

## 3. Fachliche Erweiterung: Port Forwarding

## 3.1 Domain/Contracts
`src/shared/contracts.ts` erweitern:
1. `WorkspacePortMapping` einfuehren:
- `hostPort: number`
- `containerPort: number`
- `protocol: 'tcp' | 'udp'` (default `tcp`)
2. `WorkspaceCreateInput` erweitern um:
- `ports?: WorkspacePortMapping[]`
- optional weitere in Spec vorgesehene Felder: `environment`, `startupCommand`, `importPath`
3. Neuer IPC-Read-Endpunkt:
- `workspace.portAvailability` (bulk-pruefbar)

## 3.2 Persistenz
SQLite-Schema erweitern (neue Migration `0002_workspace_ports.sql`):
1. Tabelle `workspace_ports`:
- `id` (PK)
- `workspace_id` (FK)
- `host_port`
- `container_port`
- `protocol`
- Unique-Constraint: (`host_port`, `protocol`)
2. Repository-Layer:
- Ports mit Workspace laden/speichern/loeschen

## 3.3 Runtime (Docker)
`RuntimeAdapterDockerCli` erweitern:
1. `docker container create` mit `-p host:container[/proto]` generieren.
2. Vor Start/Create optional Runtime-Validierung:
- Docker-seitige Kollisionen sauber abbilden.

## 3.4 Port-Konfliktlogik
Neues `PortPolicyService`:
1. Check A: Interne Kollisionen in DB (andere Workspaces belegen Port bereits).
2. Check B: Lokale Host-Port-Belegung (Netzwerkprobe via Node `net` auf `127.0.0.1:hostPort`).
3. Ergebnisobjekt pro Port:
- `available: boolean`
- `reason?: 'workspace_conflict' | 'host_in_use'`
- `conflictingWorkspaceId?: string`
4. Policy:
- `workspace.create` blockiert bei nicht verfuegbaren Ports (`PolicyError` mit handlungsorientierter Meldung).

## 3.5 UI-Integration
Renderer/App:
1. Create-Dialog um Port-Liste erweitern (mehrere Eintraege, Add/Remove).
2. Live-Check oder Preflight-Check ueber `workspace.portAvailability`.
3. Warnung anzeigen, wenn:
- Port schon in anderem Workspace konfiguriert ist.
- Port lokal bereits belegt ist.
4. Erstellen nur erlauben, wenn alle Ports verfuegbar.

## 4. VSCode Server-Volume (Phase-2-Sollstand schliessen)

1. Zentrales Docker-Volume fuer VSCode-Server einfuehren.
2. Workspace-Start/Create so erweitern, dass Volume gemountet wird.
3. Asset-Handling fuer Server-Binaries mindestens als klarer Host-Management-Pfad implementieren (mit sauberer Fehlerbehandlung).
4. Connect darf Status nicht mutieren, Fehler nur in Logs/UI.

## 5. MCP/Secrets auf v1-Sollstand

## 5.1 SecretStore
1. In-Memory-Store ersetzen durch Windows Credential Manager/DPAPI Adapter.
2. Klartext-Secret darf nie in DB, IPC-Responses oder Logs auftauchen.

## 5.2 MCP Wrapper Lifecycle
1. Wrapper-Orchestrierung mit klaren Use-Cases:
- ensure/create/start/health/restart
2. Tool-Statusmodell mit transparenten Fehlern.
3. `mcpTool`-Projektionen bleiben strikt secret-frei.

## 5.3 UI/MCP Flow
1. MCP Add/Edit/Delete mit Secret-Ref-Mechanik konsistent machen.
2. Optional `mcpTool.get` einfuehren, falls Detailansicht benoetigt.

## 6. Teststrategie v3 (echte Runtime-Qualitaet)

## 6.1 Unit
1. Validatoren und Policy-Guards auf Funktionsverhalten testen (nicht nur Source-Matches).
2. PortPolicyService mit Konflikt-Szenarien testen.
3. Error-Mapping inkl. `PersistenceError` testen.

## 6.2 Integration
1. Docker Runtime Adapter mit Runner-Stubs auf Exitcode/Output-Mapping.
2. VSCode Connector Command-Building und Fehlerpfade.
3. SecretStore Adapter (DPAPI/CredMgr) auf Set/GetRef/Delete.

## 6.3 E2E
1. Workspace Flow:
- `Create(auto-start, mit Ports) -> Connect -> Stop -> Start -> Delete`
2. MCP Flow:
- `Create(with secret) -> Start/Health -> Update -> Delete`
3. Port-Flow:
- Duplicate Port in anderem Workspace => blockiert.
- Lokal belegter Port => blockiert.

## 6.4 Contract
1. IPC-Request/Response gegen echte Handler-Aufrufe validieren.
2. UI-Readmodels auf Feldvollstaendigkeit und Semantik testen.

## 7. Reihenfolge der Umsetzung

1. Spec/Plan Sync (Dokumente zuerst, damit Soll-Stand eindeutig ist).
2. Port-Contracts + Migration + Policy + Runtime + UI (hohe fachliche Prioritaet).
3. VSCode Server-Volume schliessen.
4. MCP/SecretStore auf Sollstand bringen.
5. Tests auf Runtime-Niveau umstellen und CI stabilisieren.

## 8. Abnahmekriterien (v3)

1. Spezifikation und Implementierung sind synchron (insb. `Create` Auto-Start).
2. Port-Mapping ist end-to-end nutzbar inkl. Konfliktpruefung (Workspace + Host).
3. VSCode Server-Volume-Mechanismus ist implementiert und dokumentiert.
4. MCP + SecretStore entsprechen v1-Sicherheitsanforderungen (kein Klartext-Leak).
5. Testpyramide ist substantiell auf echte Runtime-Tests umgestellt.
6. `npm run typecheck`, `npm run build`, `npm run test` gruen.

## 9. Offene Risiken

1. Windows-spezifische Unterschiede bei Portbelegungspruefung (IPv4/IPv6/Firewall) muessen sauber behandelt werden.
2. DPAPI/CredMgr-Integration braucht robuste Error-Messages fuer fehlende Berechtigungen.
3. VSCode-Extension-Regressionen sollten mit fallback-faehiger Connect-Strategie abgesichert werden.
