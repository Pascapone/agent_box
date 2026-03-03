# Handoff: Managed Window Tracking Implemented, Load/Connect Runtime Regressions Unresolved

## Session Metadata
- Created: 2026-03-01 16:35:00
- Project: C:\Users\pasca\Coding\agent-in-a-box
- Branch: master
- Session duration: ca. 3.5h

### Recent Commits (for context)
  - c160ca5 pre rework
  - e8df46d skill setup
  - f4b99d9 imlemented connect shell
  - 513a676 ui fixes

## Handoff Chain

- **Continues from**: [2026-02-28-230906-layout-window-inventory-breakthrough-and-tracking-next-steps.md](./2026-02-28-230906-layout-window-inventory-breakthrough-and-tracking-next-steps.md)
  - Previous title: Layout Window Inventory Breakthrough + Managed Window Tracking Next Steps
- **Supersedes**: None

> Review the previous handoff for full context before filling this one.

## Current State Summary

Ziel dieser Session war die Umsetzung von workspace-spezifischem Fenstertracking (`managed windows`) und die Nutzung dieses Scopes im Layout-Manager. Die Implementierung ist weitgehend abgeschlossen (Persistenz, IPC, UI-Scope, Bulk-Close, Tracking bei Connect). Der User bestätigt, dass Inventory-Scope jetzt korrekte workspace-gebundene Fenster zeigt und Preset-Save funktioniert. Es bestehen aber zwei kritische Laufzeitprobleme: (1) Bei `Load` werden Shell-Fenster kurz korrekt positioniert und schließen sich dann sofort. (2) `Connect VSCode` öffnet kein Fenster mehr. Mehrere Patches wurden versucht (applyBounds PowerShell-Fix, Load-Mapping auf managed-only, Tracking-Modus sync/async), aber die Kernprobleme sind noch offen.

## Codebase Understanding

### Architecture Overview

- `WorkspaceModule` triggert `connect`/`connectShell`; Tracking-Logik hängt jetzt direkt daran und schreibt in `workspace_managed_windows`.
- `LayoutModule` nutzt Inventory + Presets; neu ist Scope-Handling (`managed` vs `all`) inkl. source-tagging und `closeAllManagedWindows`.
- `WindowManager` enumeriert und klassifiziert Fenster via PowerShell/Win32; `applyBounds` und `closeWindows` laufen ebenfalls über PowerShell.
- IPC-Layer (`register-ipc.ts`) entpackt `LayoutModule`-Responses via `unwrapModuleResult`.

### Critical Files

| File | Purpose | Relevance |
|------|---------|-----------|
| src/main/backend/services/workspace.module.ts | Connect/ConnectShell + managed tracking | Verdächtiger Bereich für VSCode-Connect Regression und Load-Spawn-Verhalten |
| src/main/backend/services/layout.module.ts | Inventory, save/load, close-all | Load-Flow (Mapping/Spawn/Apply) und Statusreport |
| src/main/backend/adapters/window-manager.ts | Win32 Enumeration/SetWindowPos/Close | applyBounds/close behavior bei Shell-Fenstern |
| src/main/backend/repositories/workspace.repository.ts | DB read/write managed windows | Tracking-Zustände `active/stale/closed` |
| src/main/backend/persistence/database.ts | Migrationen | Tabelle `workspace_managed_windows` |
| src/shared/contracts.ts | API/IPC-Verträge | Neue scope-/closeAll-Typen |
| src/renderer/src/App.tsx | Layout-Modal UI | Scope-Toggle, close-all button, Load-Result Anzeige |
| src/main/backend/ipc/register-ipc.ts | IPC registration/validation | Neue Channels und Payload-Validatoren |
| .docs/guides/layout-window-inventory-debugging-guide.md | Historischer Debug-Kontext | Baseline und bekannte IPC/diagnostic gotchas |

### Key Patterns Discovered

- `IpcDispatcher` wrapped immer als `IpcResult`; Module mit `IpcResult` müssen in `register-ipc.ts` entpackt werden.
- Für Fenster-/Desktop-Themen ist `workspace_logs` + `app_logs` in SQLite die primäre Wahrheitsquelle.
- `layout.inventory` kann jetzt bewusst leer sein (`managed` scope), während raw debug hunderte Fenster zeigt (`all discovered` Kontext).
- UI-Aktionen laufen über `runAction`; lange Backend-Operationen blockieren wahrgenommenen UX-Flow sofort.

## Work Completed

### Tasks Finished

- [x] Plan erstellt und im Repo gespeichert: `.docs/plans/2026-03-01-managed-window-tracking-plan.md`
- [x] Spec angepasst auf neue Contracts/Persistenzdetails (`window-layout-management` auf v2.2.0)
- [x] `managed windows` Datenmodell inkl. DB-Migration (`0005_workspace_managed_windows.sql`) implementiert
- [x] Repository-Methoden für managed windows ergänzt (upsert/list/touch/state)
- [x] Contracts + IPC + Preload um scope und close-all erweitert
- [x] Layout-UI um Scope-Toggle und `Close All Managed` erweitert
- [x] `loadPreset` auf managed-only inventory/mapping umgestellt
- [x] `applyBounds` PowerShell-Progress-Fix (kein false-negative Fehler mehr)
- [x] Typecheck + Testsuite mehrfach erfolgreich ausgeführt
- [ ] Kritische Runtime-Probleme (VSCode Connect, Shell schließt nach Load) gelöst

### Files Modified

| File | Changes | Rationale |
|------|---------|-----------|
| .docs/plans/2026-03-01-managed-window-tracking-plan.md | Neuer Umsetzungsplan | User-Wunsch: Plan persistieren vor Ausführung |
| specs/window-layout-management/spec.md | Version/updated + Schnittstellen ergänzt | Spec als Source of Truth an Implementierungsstand angepasst |
| src/shared/contracts.ts | Neue scope/managed/close-all Typen + API-Signaturen | Einheitlicher Vertrag über Main/Preload/Renderer |
| src/preload/index.ts | `layout.inventory` mit scope, neues `closeAllManaged` | IPC bridge vervollständigt |
| src/main/backend/persistence/database.ts | Migration `0005_workspace_managed_windows.sql` | Persistentes workspace-spezifisches Tracking |
| src/main/backend/repositories/types.ts | `ManagedWindowRecord` ergänzt | Repository-Typisierung |
| src/main/backend/repositories/workspace.repository.ts | managed window CRUD/state helper | Datenhaltung und Reconcile-Support |
| src/main/backend/adapters/window-manager.ts | `closeWindows`, `applyBounds` Progress-Fix | Bulk-close + stabileres PowerShell-Verhalten |
| src/main/backend/services/workspace.module.ts | Tracking bei connect/connectShell, sync/async tracking mode | Neue managed-window Erfassung |
| src/main/backend/services/layout.module.ts | Inventory scope, managed reconcile, closeAll, managed-only load mapping | Kernfeature + Folgefiks |
| src/main/backend/ipc/register-ipc.ts | Payload validator + channel registration aktualisiert | Neue Backend-Schnittstellen |
| src/renderer/src/App.tsx | Scope-Toggle, source badge, close-all UI + state | Nutzersteuerung und Transparenz im Modal |
| test/unit/layout-module.test.ts | Neue Tests für scope und close-all | Verhaltensabsicherung |
| test/unit/policy-and-safety.test.ts | WorkspaceModule ctor angepasst | Test-kompatibel nach Signaturänderung |
| test/e2e/workspace-lifecycle.e2e.test.ts | WorkspaceModule ctor angepasst | Test-kompatibel nach Signaturänderung |
| test/contract/ipc-contracts.test.ts | WorkspaceModule ctor angepasst | Test-kompatibel nach Signaturänderung |

### Decisions Made

| Decision | Options Considered | Rationale |
|----------|-------------------|-----------|
| Managed windows in SQLite persistieren | in-memory vs DB vs hybrid | DB liefert stabile Workspace-Zuordnung über Neustarts |
| Inventory default auf `managed` mit Toggle | managed-only ohne toggle vs all-default | Rauscharm + Debug weiterhin möglich |
| Load-Mapping auf managed-only umstellen | global inventory vs managed-only | Verhindert Mapping auf fremde Fenster |
| Connect-Tracking in `WorkspaceModule` integrieren | separater tracker service vs inline | Geringerer Integrationsaufwand in bestehende Flows |
| Connect-Tracking-Modi (`sync`/`async`) | immer sync vs immer async | UI-Connect soll schnell sein, Load benötigt deterministische Zuordnung |
| applyBounds stdout explizit erzwingen | bestehendes Verhalten belassen | CLIXML progress auf stderr erzeugte false-negative Fehler |

## Pending Work

### Immediate Next Steps

1. Root cause für "Shell schließt nach Load" isolieren:
   - Reproduktion mit minimalem Fall (1 shell slot).
   - Korrelation zwischen `workspace.connectShell`, `layout.preset.load`, `closeWindows` und Prozess-Lifecycle (PID/HWND) loggen.
   - Prüfen, ob ein falsches Fenster als managed markiert wird (kurzlebiger Launcher/host) und danach natürlich endet.
2. `Connect VSCode` Regression beheben:
   - In `workspace_logs` ist `workspace.connect` erfolgreich, aber `layout.managed.track` meldet Timeout.
   - Prüfen, ob VSCode überhaupt gestartet wird (`VSCodeConnector.connect`) oder Spawn still fehlschlägt/ignored.
   - Zusätzlich child-process launch diagnostics ergänzen (executable, args, spawn errors, exit code wenn verfügbar).
3. Tracking-Härtung:
   - Candidate-Stabilität über mehr als 2 Sichtungen + optional Mindestlebenszeit.
   - Ausschlussregeln für transient shell host Fenster erweitern.
   - Optional: beim Load spawned Fenster zusätzlich über startedBy/creation-time korrelieren, nicht nur delta gegen baseline.

### Blockers/Open Questions

- [ ] Blocker: Runtime-Verhalten tritt nur in echter Desktop-Interaktion auf; Tests decken das nicht ab.
- [ ] Open Question: Schließt die Shell wegen User32-Operationen, wegen `docker exec` Endzustand oder wegen falscher PID/HWND-Zuordnung?
- [ ] Open Question: Warum liefert `workspace.connect` (VSCode) Erfolg ohne sichtbares Fenster in aktuellen Läufen?

### Deferred Items

- Zusätzliche E2E-Tests mit echten Windows-Fenstern (nicht nur wiring checks) sind deferred, da CI/Headless ungeeignet.
- Feingranulare UI-Statusanzeige für tracking retries wurde nicht gebaut, um Fokus auf Fehlerbehebung zu halten.

## Context for Resuming Agent

### Important Context

Der funktionale Fortschritt ist real (managed inventory scoping + save), aber der Load-Flow ist weiterhin produktkritisch defekt. Das aktuelle Symptombild laut User:  
1) Shell-Fenster werden bei `Load` geöffnet/positioniert und schließen unmittelbar danach.  
2) `Connect VSCode` öffnet kein Fenster.  
Logs zeigen aktuell keine Hard-Errors mehr für applyBounds; stattdessen häufig scheinbar erfolgreiche Events mit falschem Ergebnis:
- `layout.preset.load` meldet oft `failedSlots:0`, `startedCounts` teils `0`, teils `shell:1`.
- Direkt danach Inventory teilweise `count:0` im managed scope.
- Für VSCode: `workspace.connect` loggt success, aber `layout.managed.track` meldet Timeout (`No newly launched managed windows detected in timeout`).

Wichtig: Es wurde bereits ein Regression-Fix versucht (Load mapping auf managed-only, tracking sync/async). Das hat die Kernprobleme nicht entfernt. Nächster Agent sollte **nicht** weiter blind an Mapping drehen, sondern Prozess-/Fenster-Lifecycle instrumentieren (vor allem welche PID/HWND wirklich als managed persistiert wird und ob diese Instanz ein kurzlebiger Launcher ist).

### Assumptions Made

- `workspace.connect` sollte semantisch "Window launch attempted" bedeuten; aktuell wird Erfolg ohne Verifikation zurückgegeben.
- Kurzlebige neue Fenster (insb. Shell host) können als false-positive managed kandidat markiert worden sein.
- `Load` kann korrekt mappen und repositionieren, aber das gemappte Fenster kann unmittelbar danach extern enden (nicht zwingend durch `SetWindowPos`).

### Potential Gotchas

- `workspace_logs` und `app_logs` liegen in `%APPDATA%\agent-in-a-box\agent-in-a-box.sqlite`; hier steht die echte Laufzeitwahrheit.
- IPC-Layer bleibt empfindlich für Response-Shape; weiterhin `unwrapModuleResult` für layout channels beibehalten.
- `layout.inventory` im scope `managed` kann leer sein trotz hoher raw window count; immer scope mitdenken.
- Test-Suite ist aktuell hauptsächlich static/wiring-orientiert und erkennt diese Desktop-Runtime-Probleme nicht.

## Environment State

### Tools/Services Used

- Electron + React app (lokal, Windows)
- PowerShell + Win32 API (`EnumDesktopWindows`, `SetWindowPos`, `PostMessage(WM_CLOSE)`)
- SQLite DB in `%APPDATA%\agent-in-a-box\agent-in-a-box.sqlite`
- NPM scripts: `typecheck`, `test`
- Spec validation: `.agents/skills/spec-driven-development/scripts/validate_specs.py`

### Active Processes

- Keine absichtlich vom Agenten gestarteten Background-Prozesse persistent hinterlassen.
- User hatte während Debugging VSCode/Shell Fenster manuell geöffnet/geschlossen.

### Environment Variables

- `APPDATA`
- `LOCALAPPDATA`
- `VSCODE_PATH` (optional)
- `ELECTRON_RENDERER_URL` (Dev)

## Related Resources

- Voriger Handoff: `.docs/handoffs/2026-02-28-230906-layout-window-inventory-breakthrough-and-tracking-next-steps.md`
- Guide: `.docs/guides/layout-window-inventory-debugging-guide.md`
- Neuer Plan: `.docs/plans/2026-03-01-managed-window-tracking-plan.md`
- Spec: `specs/window-layout-management/spec.md`
- Backend:
  - `src/main/backend/services/workspace.module.ts`
  - `src/main/backend/services/layout.module.ts`
  - `src/main/backend/adapters/window-manager.ts`
  - `src/main/backend/repositories/workspace.repository.ts`
  - `src/main/backend/ipc/register-ipc.ts`
- Frontend/Contracts:
  - `src/renderer/src/App.tsx`
  - `src/shared/contracts.ts`
  - `src/preload/index.ts`
- DB log inspection helper (used in session): inline python/sqlite commands against `%APPDATA%\agent-in-a-box\agent-in-a-box.sqlite`

## User Feedback

### Session Reflection

**What went well:**
- Managed-window scoping solved the original inventory contamination issue.
- Plan-first workflow was followed as requested (plan persisted, then executed).
- Diagnostics via SQLite logs provided concrete signals for each iteration.

**What was challenging:**
- Desktop runtime behavior (window lifecycle) diverged from static tests.
- "Success" logging in connect/load paths masked underlying functional failures.
- Multiple fixes improved symptoms but not the critical end behavior.

**Time-consuming areas:**
- Iterative load/connect debugging with partial regressions.
- Distinguishing mapping issues from lifecycle/launcher-process issues.

### Questions for User

1. Soll der nächste Agent beim Debugging zusätzliche temporäre Debug-Ausgaben im UI anzeigen (z. B. tracked runtimeId/pid/hwnd pro Load-Schritt), auch wenn das UI dadurch kurzfristig unruhiger wird?
2. Darf der nächste Agent testweise die Tracking-Logik für VSCode/Shell separat toggeln (Feature-Flag), um die beiden Problemfelder isoliert zu debuggen?

### Suggested Knowledge Additions

| Item | Type | Justification | Priority |
|------|------|---------------|----------|
| `workspace.connect` currently returns success without launch verification | gotcha | Führt zu irreführenden "success but nothing opened" Diagnosen | HIGH |
| Managed-window runtime bugs are not covered by current test suite | pattern | Verhindert falsches Vertrauen in grüne Tests bei Desktop-Problemen | HIGH |
| Always inspect SQLite logs (`workspace_logs`, `app_logs`) before adjusting heuristics | convention | Spart Iterationen und isoliert Fehlerursachen schneller | HIGH |

### Project Understanding

Rating: 4
- Core architecture and IPC/data flows are understood well.
- Remaining gap is deep runtime lifecycle behavior for spawned desktop windows under Windows.

## Important Context

Der produktkritische Restfehler besteht weiterhin: `Load` führt bei Shell zu kurz sichtbarer Positionierung und anschließendem Schließen; `Connect VSCode` meldet Erfolg, öffnet aber kein sichtbares Fenster. Diese Session hat die Ursache nicht behoben, aber den Problemraum eingegrenzt (Tracking-/Lifecycle-Ebene statt reine Mapping-UI-Ebene).

## Immediate Next Steps

1. Lifecycle-Instrumentierung für beim Load/Connect erzeugte Fenster (PID/HWND-Entstehung, Lebensdauer, Zuordnung).
2. VSCode-Launch-Verifikation im Connector einbauen und gegen `workspace.connect`-Erfolg verdrahten.
3. Tracking-Kandidaten-Filter gegen kurzlebige Launcher-Fenster härten und anschließend erneut mit realen Desktop-Szenarien prüfen.

---

**Security Reminder**: Before finalizing, run `validate_handoff.py` to check for accidental secret exposure.
