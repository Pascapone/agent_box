# Implementierungsplan v1: MCP Mirror Wrapper

Stand: 2026-02-28  
Status: Geplant (ausfuehrungsbereit)  
Basis: `.docs/plans/2026-02-28-mcp-mirror-design-plan.md`, `spec.md`

## 1. Ziel

Der zentrale MCP-Mirror wird so implementiert, dass Agenten `Tools`, `Resources` und `Prompts` transparent nutzen koennen, waehrend Secrets strikt im SecretStore verbleiben.

## 2. Verbindlicher Scope

1. Upstream-Transporte: `stdio`, `streamable-http`
2. Spiegelung: `tools`, `resources`, `prompts`
3. Security: kein Secret-Klartext in DB, Logs, IPC, Workspace-Config
4. Namensmodell: Namespace-Praefix pro Upstream
5. Protokollziel: MCP `2025-11-25`

## 3. Arbeitspakete

## Phase 0: Foundation und Contracts

Backend:
1. Zentrale Typen anlegen:
- `McpUpstreamConfig`
- `SecretRefBinding`
- `McpMirrorEntry`
2. Validation-Schemas fuer alle neuen IPC-Payloads.
3. Fehlerobjekte fuer Mirror/Upstream-Fehler vereinheitlichen.

IPC:
1. Endpunkte definieren und registrieren:
- `mcp.upstream.list/create/update/delete`
- `mcp.upstream.validate`
- `mcp.mirror.status`
- `mcp.mirror.restart`

Abnahme:
1. Typecheck ohne Regression.
2. Contract-Tests fuer neue Endpunkte vorhanden.

## Phase 1: Registry + Secret Binding

Backend:
1. Persistenz fuer Upstream-Configs (secret-frei) in Repository/Migration.
2. SecretRef-Binding-Logik:
- `env`-Injection fuer `stdio`
- Header-Injection fuer `streamable-http`
3. Redaction-Hook zentral auf Mirror-Fehlerpfaden.

Abnahme:
1. Persistierte Daten enthalten nur SecretRefs.
2. Laufzeit kann SecretRefs erfolgreich aufloesen.
3. Logs sind redacted.

## Phase 2: Mirror Lifecycle und Health

Backend:
1. Lifecycle-Usecases implementieren:
- `ensure`
- `create`
- `start`
- `health`
- `restart`
2. Statusmodell pro Upstream:
- `healthy`, `degraded`, `error`, `disabled`
3. Isolierte Fehlerbehandlung: Ausfall eines Upstreams darf andere nicht blockieren.

Abnahme:
1. `mcp.mirror.status` liefert valide Aggregation.
2. Restart-Pfad funktioniert pro Upstream und global.

## Phase 3: Tools Mirroring

Backend:
1. Namespace-Mapping fuer Tool-Namen (`<namespace>.<toolName>`).
2. Routing:
- `tools/list` aggregiert und namespaced.
- `tools/call` routet korrekt zum Ursprung.
3. Fehlerweitergabe protokolltreu (JSON-RPC / MCP-konform).

Abnahme:
1. Mehrere Upstreams mit kollidierenden Tool-Namen sind stabil.
2. Tool-Calls liefern erwartete Responses/Errors.

## Phase 4: Resources + Prompts Mirroring

Backend:
1. `resources/list`, `resources/read` spiegeln und namespace-stabil abbilden.
2. `prompts/list`, `prompts/get` spiegeln und namespace-stabil abbilden.
3. Capability-Projection nur fuer tatsaechlich verfuegbare Features.

Abnahme:
1. Vollstaendige Transparenz fuer Tools/Resources/Prompts erreicht.
2. Partielle Capabilities werden korrekt kommuniziert.

## Phase 5: UI-Integration (MCP Management)

Renderer:
1. Upstream-Verwaltung (Create/Edit/Delete) mit Template-basiertem Formular.
2. SecretRef-Mapping im Formular (ohne Klartext-Roundtrip).
3. Validate-Preflight im Dialog:
- technische Felder
- Verbindung
- initialize/discovery
4. Status-/Diagnoseansicht fuer Upstreams.

Abnahme:
1. Neuen Upstream anlegen -> validieren -> aktivieren funktioniert end-to-end.
2. UI zeigt keine Secret-Klartexte.

## Phase 6: Security Hardening und Release Gate

1. Security-Tests finalisieren:
- No-Leak in DB
- No-Leak in Logs
- No-Leak in IPC
2. E2E-Szenarien finalisieren:
- Add/Validate/Enable/Call
- Secret-Rotation
- Upstream-Fail/Recover
3. Dokumentationssync (`spec.md`/Plan/IPC-Contracts) abschliessen.

Abnahme:
1. Alle Security-Gates gruen.
2. `npm run typecheck`, `npm run build`, `npm run test` gruen.

## 4. Teststrategie (konkret)

1. Contract-Tests:
- neue IPC-Endpunkte (Requests/Responses/Errors)
- Namespace-Kollisionsfaelle

2. Integration:
- `stdio` Upstream mit env-secret-injection
- `streamable-http` Upstream mit header-secret-injection
- lifecycle/health/restart

3. E2E:
- agent-seitige Nutzung wie nativer MCP (`tools/resources/prompts`)
- Secret-Rotation ohne Workspace-Expose
- gezielte Fehlerbilder bei fehlenden/ungueltigen SecretRefs

## 5. Risiken und Gegenmassnahmen

1. Unterschiedliche Upstream-Qualitaet (inkonsistente MCP-Implementierungen):
- harte Validate-Checks + klares Degraded-Handling

2. HTTP-Session-/Header-Details:
- Spezifikationsnahe Adapter mit dedizierten Integrationstests

3. Secret-Leak in Randfaellen:
- zentrale Redaction + explizite Leak-Tests + Code-Review-Gate

## 6. Reihenfolge und Milestones

1. M1: Phase 0-1 abgeschlossen (Contracts + Registry + SecretBinding)
2. M2: Phase 2-3 abgeschlossen (Lifecycle + Tools stabil)
3. M3: Phase 4 abgeschlossen (Resources + Prompts)
4. M4: Phase 5-6 abgeschlossen (UI + Security/E2E + Release Gate)

## 7. Definition of Done

1. Mirror liefert fuer Agenten transparentes MCP-Verhalten fuer alle drei Domains.
2. Neue Upstreams sind ueber Template + Validate reproduzierbar onboardbar.
3. Keine Secret-Leaks ueber DB, Logs, IPC oder Workspace-Konfiguration.
4. Alle technischen Gates laufen fehlerfrei.
