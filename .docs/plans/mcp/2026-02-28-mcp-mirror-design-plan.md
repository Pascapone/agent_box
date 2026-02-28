# MCP Mirror Design- und Umsetzungsplan (v1)

Stand: 2026-02-28  
Status: Geplant (Decision Complete)  
Grundlagen: `spec.md`, `design/design-system.md`, MCP-Spezifikation `2025-11-25`

## 1. Ziel und Kurzbeschreibung

Ziel ist ein zentraler `MCP Mirror Wrapper`, der mehrere Upstream-MCP-Server transparent spiegelt, waehrend Secrets strikt ausserhalb von Workspaces bleiben.

Der Mirror soll fuer Agenten so wirken wie native MCP-Server, inklusive:
- `Tools`
- `Resources`
- `Prompts`

Sicherheitsprinzip:
- Secrets liegen nur im `SecretStore` (Windows Credential Manager / DPAPI).
- Workspaces und Agenten sehen nur secret-freie Konfigurationen.
- Secret-Werte werden nie in DB, Logs, IPC-Responses oder Workspace-Konfiguration persistiert.

## 2. Verbindliche Entscheidungen

1. Feature-Scope v1:
- Vollstaendige Spiegelung von `Tools + Resources + Prompts`.

2. Unterstuetzte Upstream-Transporte:
- `stdio`
- `Streamable HTTP`

3. Kollisionsstrategie:
- Harte Namespace-Praefixe pro Upstream (`<namespace>.<name>`).

4. Onboarding neuer MCP-Server:
- Template-basiert mit technischer Validierung (Preflight), keine reine Freiform.

5. Isolationsmodell:
- Ein zentraler Mirror-Wrapper-Container fuer alle konfigurierten Upstreams.

6. Auth fuer HTTP-Upstreams:
- Token/API-Key ueber SecretRefs.
- Kein interner OAuth-Clientflow in v1.

7. Protokoll-Pinning:
- Normative MCP-Spezifikation: `2025-11-25`.

## 3. Soll-Architektur

### 3.1 Komponenten

1. `MCPModule` (Domain-Orchestrierung)
- Verwaltet CRUD fuer Upstream-Definitionen.
- Steuert Mirror-Reindex und Statusprojektionen.

2. `McpUpstreamRegistry`
- Persistiert Upstream-Definitionen ohne Klartext-Secrets.
- Haelt Namespace, Transport und Secret-Bindings.

3. `SecretBinder`
- Loest SecretRefs nur zur Laufzeit auf.
- Injiziert Werte in `env` (stdio) oder Header (HTTP).

4. `MirrorRouter`
- Nimmt Mirror-Anfragen entgegen.
- Routet Protokolltreu zu passendem Upstream.
- Wendet Namespace-Mapping an.

5. `MirrorLifecycleService`
- Use Cases: `ensure`, `create`, `start`, `health`, `restart`.
- Liefert transparentes Statusmodell pro Upstream.

6. `SecretRedactor`
- Zentrale Redaction in allen Log-/Fehlerpfaden.

### 3.2 Laufzeitmodell

1. Ein zentraler Wrapper-Prozess/Container.
2. Pro Upstream ein verwalteter Client-Kanal (`stdio` Prozess oder HTTP Session).
3. Mirror bietet aggregierte Sicht auf alle registrierten Upstreams.
4. Ausfall eines Upstreams darf andere Upstreams nicht blockieren.

## 4. Protokollanforderungen (MCP 2025-11-25)

1. JSON-RPC 2.0 strikt einhalten.
2. Lifecycle korrekt fahren:
- `initialize`
- `notifications/initialized`
3. Server-Capabilities nur deklarieren, wenn sie effektiv unterstuetzt sind.
4. Gespiegelte Methoden:
- Tools: `tools/list`, `tools/call`
- Resources: `resources/list`, `resources/read`
- Prompts: `prompts/list`, `prompts/get`
5. Streamable-HTTP Session-/Header-Semantik nach Spezifikation einhalten.
6. Fehler semantisch und strukturell konsistent weiterreichen (inkl. Code/Message/Data).

## 5. Konfigurationsmodell (Public Types / Interfaces)

### 5.1 Neuer Typ: `McpUpstreamConfig`

Pflichtfelder:
- `id: string`
- `displayName: string`
- `namespace: string`
- `transport: 'stdio' | 'streamable-http'`
- `enabled: boolean`

Transport-spezifisch:
- `stdio`:
  - `command: string`
  - `args: string[]`
  - `envTemplate: Record<string, string>`
- `streamable-http`:
  - `baseUrl: string`
  - `headersTemplate: Record<string, string>`
  - `timeoutMs: number`

Secrets:
- `secretBindings: SecretRefBinding[]`
- Binding-Targets: `env` oder `http-header`
- Persistiert wird nur Referenzmetadaten, nie Wert.

### 5.2 Neuer Typ: `McpMirrorEntry`

- `upstreamId: string`
- `namespace: string`
- `status: 'healthy' | 'degraded' | 'error' | 'disabled'`
- `lastHealthAt: string | null`
- `capabilities: { tools: boolean; resources: boolean; prompts: boolean }`
- `exposedCounts: { tools: number; resources: number; prompts: number }`
- `lastErrorCode?: string`
- `lastErrorMessage?: string` (redacted)

## 6. IPC/API-Vertraege

Neue Endpunkte:
1. `mcp.upstream.list()`
2. `mcp.upstream.create(payload)`
3. `mcp.upstream.update(payload)`
4. `mcp.upstream.delete(id)`
5. `mcp.upstream.validate(payload)` (Preflight, ohne Persistenz)
6. `mcp.mirror.status()`
7. `mcp.mirror.restart(upstreamId?)`

Regeln:
- Alle Payloads via Runtime-Schema validieren.
- Responses sind secret-frei.
- Fehlerobjekte bleiben handlungsorientiert und technisch auswertbar.

## 7. Datenfluss

### 7.1 Add New MCP Server

1. UI zeigt Template-Dialog (`stdio` oder `streamable-http`).
2. Nutzer befuellt technische Felder + Secret-Ref-Bindings.
3. `mcp.upstream.validate` fuehrt Preflight aus:
- Schema valid
- Verbindung moeglich
- `initialize` erfolgreich
- mindestens eine Discovery-Methode erreichbar
4. Bei Erfolg: Persistenz + Mirror-Reindex.
5. Mirror publiziert namespace-praefixte Entities.

### 7.2 Mirror-Call

1. Agent ruft gespiegelten Namen auf (z. B. `github.search`).
2. Router mappt auf Upstream + Originalname.
3. SecretBinder injiziert Laufzeit-Secrets.
4. Upstream-Call wird ausgefuehrt.
5. Antwort/Fehler wird protokolltreu und redacted zurueckgegeben.

## 8. Sicherheitsanforderungen

1. Keine Klartext-Secrets in:
- SQLite-Tabellen
- Logs
- IPC-Responses
- Workspace-Konfigurationen

2. Secret-Rotation:
- SecretRef bleibt stabil, Wert kann im Store rotiert werden.
- Laufzeit nimmt den neuen Wert ohne Klartext-Expose auf.

3. Debug-/Fehlerausgaben:
- Immer durch `SecretRedactor` laufen.

4. Workspace-Grenze:
- Workspace erhaelt nur secret-freie MCP-Definitionen.
- Zugriff auf SecretStore nur im Main/Wrapper-Kontext.

## 9. Fehlerbilder und Fallbacks

1. Upstream nicht erreichbar:
- Status `error` oder `degraded`.
- Genaue Ursache in redacted Diagnostics.

2. SecretRef fehlt/ungueltig:
- Preflight/Persistenz blockiert oder Upstream auf `error`.
- Klare Remediation-Meldung.

3. Namespace-Konflikt:
- `validate` blockiert Speichern.

4. Partielle Capabilities:
- Mirror exponiert nur tatsaechlich unterstuetzte Features.

## 10. Teststrategie und Abnahmekriterien

### 10.1 Contract-Tests

1. JSON-RPC und Lifecycle (`initialize` + `initialized`) korrekt.
2. Methodenrouting fuer Tools/Resources/Prompts korrekt.
3. Fehlerobjekte stabil und konsistent.

### 10.2 Integrationstests

1. `stdio` Upstream mit env-Secret-Injection.
2. `streamable-http` Upstream mit Header-Secret-Injection.
3. Namespace-Praefix und Kollisionsschutz.
4. Health/Restart-Usecases.

### 10.3 Security-Tests

1. Keine Secret-Leaks in DB.
2. Keine Secret-Leaks in Logs.
3. Keine Secret-Leaks in IPC.
4. Kein Secret-Roundtrip in UI-State.

### 10.4 E2E-Szenarien

1. Add -> Validate -> Enable -> Discovery -> Call.
2. Secret-Rotation ohne Workspace-Leak.
3. Upstream-Ausfall und Recovery mit transparenten Statuswechseln.

### 10.5 Done Criteria

1. Alle MCP-Flows sind fuer Agenten transparent nutzbar.
2. Security-Gates (No-Leak) sind gruen.
3. `npm run typecheck`, `npm run build`, `npm run test` sind gruen.
4. Dokumentation und IPC-Vertraege sind synchron.

## 11. Umsetzungsphasen

1. Phase A: Typen, Registry, Validate-Preflight.
2. Phase B: Mirror fuer Tools stabilisieren.
3. Phase C: Resources + Prompts vollstaendig aktivieren.
4. Phase D: UI fuer Upstream-Management und Diagnostics.
5. Phase E: Security-Hardening und E2E-Finalisierung.

## 12. Offene Nicht-Ziele (v1)

1. Kein interner OAuth-Clientflow.
2. Kein Mirror pro Workspace.
3. Kein Legacy-SSE-Zwangspfad, solange `Streamable HTTP` verfuegbar ist.

## 13. Referenzen

1. Intro: https://modelcontextprotocol.io/docs/getting-started/intro
2. Lifecycle: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
3. Transports: https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
4. Tools: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
5. Resources: https://modelcontextprotocol.io/specification/2025-11-25/server/resources
6. Prompts: https://modelcontextprotocol.io/specification/2025-11-25/server/prompts
