# Plan: Layout Runtime Debug Mode und Root-Cause-Eingrenzung

## Ziel

Stabile, reproduzierbare Analyse des Layout-Load/Connect-Verhaltens, ohne trial-and-error am User-System. Fokus:

1. Warum Shell-Fenster nach `loadPreset` kurz erscheinen und dann verschwinden.
2. Warum `workspace.connect` (VSCode) "success" loggt, aber oft kein neues Fenster sichtbar ist.
3. Wie ein dauerhafter Debug-Mode aufgebaut wird, damit ein Agent das Problem eigenstaendig eingrenzen kann.

## Aktueller Befund (faktenbasiert)

### Gesichert aus Code

- `layout.preset.load` ruft **kein** `closeWindows` auf.
- Aktives Schliessen ist nur in `layout.managed.closeAll` implementiert.
- `workspace.connect`/`workspace.connectShell` loggen Erfolg auch dann, wenn Tracking spaeter kein neues Fenster bestaetigt.
- `VSCodeConnector.connect()` resolved aktuell unmittelbar nach `spawn(...)`, bevor ein moeglicher `error`/frueher Exit sicher bewertet wird.

### Gesichert aus Logs (2026-03-01)

- Mehrfach: `layout.preset.load` mit `failedSlots:0`, kurz danach `layout.inventory` mit `count:0` (`scope:"managed"`).
- Mehrfach: `workspace.connect` + `layout.managed.track` Warnung `No newly launched managed windows detected in timeout`.
- Kein `layout.managed.closeAll` Ereignis in den betroffenen Sequenzen.
- `workspace.start` findet vor `connectShell` statt, daher ist "immer gestoppter Workspace" nicht die Hauptursache fuer alle Faelle.

### Gesichert aus DB-Tracking

- `workspace_managed_windows` Eintraege fuer `shell` sind alle `stale`.
- Mehrere `shell` Runtime-IDs teilen sich denselben PID (16592), nur HWND variiert.
- Beobachtete Lebensdauer mehrerer Shell-Runtime-IDs: ca. 1.6s bis 59s, danach `stale`.

## Wahrscheinlichste Ursachen (priorisiert)

1. **False-positive Tracking im Launch-Delta**
- Tracking nimmt "neue Runtime-ID seit Baseline", nicht "wirklich vom Connect gestartet".
- Bei breiter Klassifizierung (`windowsterminal`, `cmd`, `conhost`, ...) koennen fremde/kurzlebige Kandidaten als managed gespeichert werden.
- Folge: `loadPreset` mappt auf instabile Instanz, `applyBounds` wirkt sichtbar, Fenster verschwindet kurz danach.

2. **Zu optimistische Connect-Semantik (VSCode)**
- `workspace.connect` signalisiert Erfolg auch ohne nachgewiesenen Launch.
- Bei Spawn-/Attach-Problemen bleibt nur ein spaeter Tracking-Timeout, aber kein harter Fehlerpfad.

3. **Fehlende Post-Load-Validierung**
- Nach `applyBounds` wird nicht verifiziert, ob gemappte Fenster nach kurzer Grace-Phase noch leben.
- Resultat kann "success" sein, obwohl Fenster unmittelbar danach weg ist.

## Hinweis zu einem beobachteten Terminalfehler

Ein waehrend der Diagnose aufgetretener Fehler
`System.Management.Automation.Internal.Host.InternalHost.ui.RawUI.WindowTitle ...`
stammt aus einem ad-hoc Repro-Command mit falscher String-Interpolation und ist **nicht** der App-Codepfad.

## Debug-Mode Design (v1)

## 1) Aktivierung

- Feature-Flag: `LAYOUT_DEBUG_MODE=1`
- Optional pro Workspace: `layoutDebugEnabled` (UI Toggle im Dev-Abschnitt)

## 2) Trace-Modell (Kernidee)

Jeder `connect`, `connectShell`, `loadPreset` Lauf bekommt eine `traceId`.

Pro Trace werden gespeichert:

- `baselineSnapshot` (vor Launch): PID/HWND/ProcessName/Title/Bounds/Kind.
- `pollSnapshots` (waehrend Tracking): gleiche Felder + `seenCount`.
- `candidateScoring`: warum Kandidat akzeptiert/verworfen wurde.
- `selectionDecision`: welcher Runtime-Kandidat fuer managed verwendet wurde.
- `postApplyCheck`: lebt das Fenster 0.5s/2s nach `applyBounds` noch?

Persistenz:

- Kurzfristig in `workspace_logs` (`context_json` strukturiert).
- Optional zusaetzlich als NDJSON unter `%APPDATA%/agent-in-a-box/debug/layout-traces/`.

## 3) Launch-Verifikation

- `connect`/`connectShell` liefern Debug-Felder:
  - `launchAttempted`
  - `launchObserved` (neue stabile Runtime gefunden)
  - `trackedRuntimeIds`
  - `warnings`
- In Debug-Mode: fehlende Verifikation als `warn` und im Load-Result als degradiertes Ergebnis markieren.

## 4) Kandidaten-Haertung fuer managed windows

Im Debug-Mode zunaechst nur messen, danach schrittweise enforce:

- Mindestlebensdauer (z. B. >= 3s sichtbar)
- Mindest-Sichtungen (z. B. >= 3 aufeinanderfolgende Polls)
- Shell-Priorisierung:
  - Titelpraefix `Workspace: <name>` bevorzugen
  - Kandidaten ohne Workspace/Container-Signal niedriger ranken
- Ausschluss: Kandidaten, die bereits vor Launch als Prozess existierten und nur HWND rotierten (nur als schwaches Signal verwenden, nicht blind)

## 5) Post-Apply-Liveness-Check

Nach `applyBounds`:

- Poll bei +500ms und +2000ms
- Wenn Runtime weg: Slotstatus `failed` mit `reason: "vanished_after_apply"`
- Kein "voller Erfolg", wenn gemappte Fenster direkt sterben

## Teststrategie (ohne schwere E2E-Last)

## A) Unit-Tests (schnell, stabil)

- `trackManagedWindowsAfterLaunch`: Auswahl- und Scoring-Logik mit synthetischen Snapshots.
- `loadPreset`: Post-Apply-Liveness-Check-Status.
- `connect` Ergebnissemantik bei Spawn-Fehler/Timeout.

## B) Simulations-Integration (headless-freundlich)

- Fake-`WindowManager` mit Zeitreihe:
  - stabile Kandidaten
  - kurzlebige Kandidaten
  - HWND-Rotation bei gleichem PID
- Erwartung: nur stabile, korrelierte Kandidaten werden managed.

## C) Optionaler manueller Smoke-Runner (nicht blockierend)

- CLI/Script fuer lokalen Windows-Run:
  - startet 1x connectShell/connect
  - sammelt Trace
  - schreibt kompakten Report
- Kann parallel laufen, ohne dauerhaft Maus/Tastatur zu blockieren.

## Umsetzungsphasen

1. **Observability First (kein Verhalten aendern)**
- TraceId, Snapshot-Logging, Post-Apply-Check nur diagnostisch.

2. **Semantik-Haertung**
- `workspace.connect`/`connectShell` Ergebnis um Verifikation erweitern.

3. **Kandidatenfilter aktivieren**
- Mindestlebensdauer/Sichtungen + Ranking-Regeln.

4. **Load-Result korrekt machen**
- `vanished_after_apply` als expliziter Fehlerstatus.

## Konkrete naechste Schritte (direkt)

1. Debug-Trace-Events fuer `loadPreset` und beide Connect-Pfade einfuehren.
2. VSCode-Launch-Connector so umbauen, dass Spawn-Fehler/frueher Exit nicht still als Erfolg durchgeht.
3. Shell-Tracking um Kandidatenmetadaten (processName/title/pid/hwnd + firstSeen/lastSeen) erweitern.
4. Zwei neue Testsuiten:
- Zeitreihen-Simulation fuer Tracking
- Post-Apply-Liveness fuer Load
5. Erst danach gezielte Verhaltensaenderungen aktivieren.

## Fresh-Session Startprotokoll (copy/paste)

1. Handoff lesen:
- `.docs/handoffs/2026-03-01-220553-layout-runtime-debug-mode-ready.md`
- `.docs/handoffs/2026-03-01-163500-layout-managed-window-load-debug.md`

2. Quick-Checks:
- `git status --short`
- `npm.cmd run test:unit`
- `npm.cmd run test:integration`

3. Runtime-Wahrheit laden (DB):
- `%APPDATA%\\agent-in-a-box\\agent-in-a-box.sqlite`
- Tabellen: `workspace_logs`, `workspace_managed_windows`, `app_logs`

4. Erste Implementierung (nur Observability):
- `traceId` in `workspace.module.ts` + `layout.module.ts`
- strukturierte Trace-Events in `workspace_logs`
- keine Verhaltensaenderung beim Mapping/Closing in Slice 1

5. Erfolg fuer Slice 1:
- Ein reproduzierter `loadPreset` Lauf zeigt lueckenlose Trace-Kette:
  - baseline -> candidate scoring -> selection -> postApply(0.5s/2s)
- Aus Logs ist eindeutig erkennbar, ob Fenster extern endet oder falsch gemappt wurde.

## Done-Kriterien fuer Problemloesung

- `connectShell`-getrackte Fenster bleiben nach `loadPreset` stabil sichtbar (kein sofortiges Verschwinden im Standardfall).
- `workspace.connect` meldet nicht mehr blind Erfolg ohne Launch-Verifikation.
- `layout.preset.load` meldet `failed` mit konkretem Reason, wenn Fenster nach Apply direkt verschwindet.
