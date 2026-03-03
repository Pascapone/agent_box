# Handoff: Layout Runtime Debug Mode vorbereitet, frische Session sofort startklar

## Session Metadata
- Created: 2026-03-01 22:05:53
- Project: C:\Users\pasca\Coding\agent-in-a-box
- Branch: master
- Session duration: ca. 45 min

### Recent Commits (for context)
  - c160ca5 pre rework
  - e8df46d skill setup
  - f4b99d9 imlemented connect shell
  - 513a676 ui fixes

## Handoff Chain

- **Continues from**: [2026-03-01-163500-layout-managed-window-load-debug.md](./2026-03-01-163500-layout-managed-window-load-debug.md)
  - Previous title: Managed Window Tracking Implemented, Load/Connect Runtime Regressions Unresolved
- **Supersedes**: None

> Review the previous handoff for full context before filling this one.

## Current State Summary

In dieser Session wurde keine weitere produktive Code-Logik geaendert, sondern der bestehende Analyse-Stand verifiziert und in einen frische-Session-faehigen Debug-Plan ueberfuehrt. Die Kernprobleme bleiben: Shell-Fenster flashen nach `loadPreset` und verschwinden, `workspace.connect` (VSCode) meldet oft Erfolg ohne nachweisbaren neuen Window-Launch. Logs/DB wurden erneut korreliert; Ergebnis: es gibt keinen Hinweis, dass `loadPreset` aktiv schliesst, sondern starke Hinweise auf instabiles/falsches managed-window Tracking plus zu optimistische Connect-Erfolgsemantik.

## Codebase Understanding

### Architecture Overview

- `LayoutModule.loadPreset()` startet fehlende Slots ueber `workspace.connect/connectShell`, mappt und ruft `windowManager.applyBounds()`.
- `loadPreset` selbst schliesst keine Fenster; aktives Schliessen existiert nur in `layout.managed.closeAll`.
- `WorkspaceModule.trackManagedWindowsAfterLaunch()` verwendet Delta gegen Baseline und speichert Kandidaten bei Stabilitaetsschwelle.
- `VSCodeConnector.connect()` resolved unmittelbar nach `spawn(...)`; der fachliche Erfolg ist dadurch aktuell "Launch attempted", nicht "Launch observed".
- Runtime-Wahrheit liegt in `%APPDATA%\\agent-in-a-box\\agent-in-a-box.sqlite` (`workspace_logs`, `app_logs`, `workspace_managed_windows`).

### Critical Files

| File | Purpose | Relevance |
|------|---------|-----------|
| src/main/backend/services/layout.module.ts | Load-Flow, Mapping, ApplyBounds, CloseAll | Direkter Ort fuer Flash+Close-Bewertung und Post-Apply-Checks |
| src/main/backend/services/workspace.module.ts | connect/connectShell + managed Tracking | Kandidatenauswahl fuer managed windows |
| src/main/backend/adapters/vscode-connector.ts | VSCode-Launch | Erfolgssignal aktuell zu optimistisch |
| src/main/backend/adapters/window-manager.ts | Inventory-Klassifikation, applyBounds, closeWindows | Runtime-Identitaet und Win32-Interaktion |
| src/main/backend/repositories/workspace.repository.ts | managed-window Persistenz/State | `active/stale/closed` Lebenszyklus |
| .docs/plans/2026-03-01-layout-runtime-debug-mode-plan.md | Verbindlicher Debug-Mode-Plan | Startpunkt fuer naechste Session |

### Key Patterns Discovered

- Gruene Tests bedeuten hier nicht Runtime-Korrektheit: viele Tests sind Wiring-/Textmatch-orientiert.
- `workspace.connect` Erfolg darf nicht als sichtbarer Launch interpretiert werden.
- `managed` Scope kann sofort leer werden, obwohl kurz vorher ein Slot als geladen gemeldet wurde; das zeigt fehlende Post-Apply-Liveness-Pruefung.
- Wiederkehrende Shell-Tracking-RuntimeIDs mit gleichem PID und wechselndem HWND sprechen fuer instabile Kandidaten.

## Work Completed

### Tasks Finished

- [x] Plan aus letzter Session auf Vollstaendigkeit fuer Fresh-Session-Einstieg geprueft.
- [x] Erneute Log-/DB-Korrelation fuer 2026-03-01 durchgefuehrt (workspace timeline + managed window states).
- [x] Wahrscheinlichste Root-Cause-Hypothesen priorisiert und abgesichert.
- [x] Debug-Plan um Fresh-Session-Protokoll und klare Done-Kriterien erweitert.
- [x] Neues Handoff fuer naechste Session erstellt.

### Files Modified

| File | Changes | Rationale |
|------|---------|-----------|
| .docs/plans/2026-03-01-layout-runtime-debug-mode-plan.md | Fresh-Session Startprotokoll + Done-Kriterien ergaenzt | Naechste Session soll ohne Kontextverlust sofort starten koennen |
| .docs/handoffs/2026-03-01-220553-layout-runtime-debug-mode-ready.md | Vollstaendig ausgefuellt | Session-uebergabe ohne TODO-Reste |

### Decisions Made

| Decision | Options Considered | Rationale |
|----------|-------------------|-----------|
| Erst Observability, dann Verhalten aendern | direkt Heuristiken aendern vs. Trace-first | Verhindert weitere Blindfixes und spart Iterationen |
| Fresh-Session-Protokoll explizit im Plan verankern | nur freie Textbeschreibung vs. konkrete Startschritte | Neue Agent-Session soll in <10 Minuten reproduzierbar arbeitsfaehig sein |
| Problemstatus unveraendert ehrlich markieren | "vermutlich gefixt" vs. offen mit klaren Hypothesen | Technische Klarheit fuer naechste Umsetzungssession |

## Pending Work

### Immediate Next Steps

1. Slice 1 implementieren: `traceId` + strukturierte Trace-Events in `workspace.module.ts` und `layout.module.ts` (ohne Verhaltensaenderung).
2. VSCode Launch-Verifikation verbessern (kein stilles Success ohne beobachteten Launch in Debug-Sicht).
3. Post-Apply-Liveness-Check fuer `loadPreset` instrumentieren (`+500ms`, `+2000ms`) und im Result kenntlich machen.

### Blockers/Open Questions

- [ ] Fuer manche Prozessdetails (CommandLine via WMI/CIM) fehlt ohne erhoehte Rechte tieferer Einblick.
- [ ] Ungeklaert bleibt, welche Klassifizierungsmerkmale fuer Shell-Kandidaten dauerhaft robust genug sind.

### Deferred Items

- Vollautomatisierte echte Desktop-E2E-Laeufe bleiben vorerst deferred; Fokus ist auf simulierten Zeitreihen-Tests + manuellen Smoke-Runner ohne Nutzerblockade.

## Context for Resuming Agent

### Important Context

Die naechste Session soll **nicht** mit weiteren Mapping-Heuristik-Fixes starten. Startpunkt ist der Plan in `.docs/plans/2026-03-01-layout-runtime-debug-mode-plan.md`, Abschnitt "Fresh-Session Startprotokoll". Die zentrale technische Aussage aus dieser Session: Es gibt keinen Beleg, dass `loadPreset` Fenster aktiv schliesst; vielmehr verschwinden getrackte Shell-Instanzen kurz nach Zuordnung (`managed` springt von 1 auf 0), was auf instabile/falsche Launch-Kandidaten und fehlende Post-Apply-Liveness-Pruefung hindeutet. Parallel ist `workspace.connect` semantisch zu optimistisch und maskiert VSCode-Launchprobleme.

### Assumptions Made

- `layout.preset.load` "success" darf ohne Post-Apply-Liveness nicht als echter Restore-Erfolg gelten.
- Ein Teil der Shell-Kandidaten stammt nicht verlaesslich aus dem konkreten `connectShell`-Launch.
- VSCode-Probleme sind mindestens teilweise ein Verifikations-/Semantikproblem im Connect-Pfad.

### Potential Gotchas

- Der Arbeitsbaum ist absichtlich dirty (viele Dateien aus vorheriger Session); nichts davon automatisch revertieren.
- `%APPDATA%`-SQLite liegt ausserhalb Workspace; fuer tiefe Loganalyse ist ggf. eskalierter Zugriff noetig.
- Ein frueher ad-hoc Testfehler mit `InternalHost.ui.RawUI.WindowTitle` war Skript-bedingt und kein Produktfehler.

## Environment State

### Tools/Services Used

- Electron/Vite App (lokal, Windows)
- PowerShell fuer Diagnosen
- SQLite in `%APPDATA%\\agent-in-a-box\\agent-in-a-box.sqlite`
- NPM Tests (`test:unit`, `test:integration`, `test:e2e`, `test:contract`)

### Active Processes

- Keine absichtlich vom Agenten als Hintergrunddienst gestarteten Prozesse hinterlassen.
- Es laufen zahlreiche bestehende `Code`, `powershell`, `WindowsTerminal` Prozesse aus normaler Arbeitsumgebung.
- Detaillierte Prozess-CommandLine via `Get-CimInstance Win32_Process` war in dieser Umgebung mit `Zugriff verweigert` eingeschraenkt.

### Environment Variables

- APPDATA
- LOCALAPPDATA
- VSCODE_PATH
- ELECTRON_RENDERER_URL

## Related Resources

- Plan: `.docs/plans/2026-03-01-layout-runtime-debug-mode-plan.md`
- Vorheriger Handoff: `.docs/handoffs/2026-03-01-163500-layout-managed-window-load-debug.md`
- Aelterer Kontext: `.docs/handoffs/2026-02-28-230906-layout-window-inventory-breakthrough-and-tracking-next-steps.md`
- Debug Guide: `.docs/guides/layout-window-inventory-debugging-guide.md`
- Kerncode:
  - `src/main/backend/services/layout.module.ts`
  - `src/main/backend/services/workspace.module.ts`
  - `src/main/backend/adapters/window-manager.ts`
  - `src/main/backend/adapters/vscode-connector.ts`
  - `src/main/backend/repositories/workspace.repository.ts`

## User Feedback

### Session Reflection

**What went well:**
- Root-cause Raum wurde enger und klarer gemacht (Tracking/Lifecycle statt blinder Mapping-Fixes).
- Plan ist jetzt frische-session-tauglich mit konkretem Startprotokoll.

**What was challenging:**
- Runtime-Effekte sind stark desktop-/timing-abhaengig und mit statischen Tests kaum sichtbar.
- Tiefe Prozessinspektion ist durch lokale Rechtegrenzen teilweise eingeschraenkt.

**Time-consuming areas:**
- Log-/DB-Korrelation ueber mehrere Laeufe und Zustandswechsel.

### Questions for User

1. Soll Slice 1 (Observability) unmittelbar in der naechsten Session umgesetzt werden, auch wenn dadurch temporaer mehr Log-Output entsteht?
2. Ist es fuer dich ok, wenn wir fuer manuelle Smoke-Runs eine sehr kleine 1-Slot-Testkonfiguration (nur Shell) als Standardfall festlegen?

### Suggested Knowledge Additions

| Item | Type | Justification | Priority |
|------|------|---------------|----------|
| `workspace.connect` Erfolg ist aktuell "launch attempted", nicht "launch verified" | gotcha | Verhindert Fehlinterpretation von Success-Logs | HIGH |
| Runtime-Probleme muessen ueber SQLite-Logtimeline validiert werden | convention | Spart Iterationen und reduziert Spekulation | HIGH |
| Tracking-Fixes ohne Trace-Observability fuehren zu Blindfix-Risiko | pattern | Stabilisiert weitere Fehlersuche | HIGH |

### Project Understanding

Rating: 4
- Architektur und Fehlerbild sind klar.
- Hauptluecke bleibt die finale robuste Tracking-Korrelation unter realer Desktop-Laufzeit.

## Important Context

`loadPreset` schliesst nach aktuellem Codepfad keine Fenster aktiv; das beobachtete Verschwinden passiert nach dem Mapping/Apply und korreliert mit instabilen managed-window Kandidaten (kurze Lebensdauer, wiederholte HWND-Rotation bei gleichem PID). Parallel signalisiert `workspace.connect` derzeit Erfolg ohne robuste Launch-Verifikation. Die naechste Session soll deshalb zuerst Observability (TraceId + strukturierte Timeline) implementieren, nicht weitere ad-hoc Mapping-Heuristiken.

## Immediate Next Steps

1. Slice 1: Trace-Observability in `workspace.module.ts` und `layout.module.ts` implementieren (ohne Verhaltensaenderung).
2. Post-Apply-Liveness fuer `loadPreset` bei +500ms/+2000ms als Debug-Signal protokollieren.
3. VSCode-Connect-Ergebnis um explizite Launch-Verifikation erweitern und Erfolg semantisch schaerfen.

---

**Security Reminder**: Before finalizing, run `validate_handoff.py` to check for accidental secret exposure.
