# Guide: Layout Window Inventory Debugging (Windows)

## Ziel

Dieser Guide beschreibt den realen Fehlerverlauf beim Layout-Manager, die Root Cause, die eingefuehrten Diagnosepunkte und den empfohlenen Debug-Ablauf fuer spaetere Sessions.

## Symptom

- UI zeigte:
  - `Window Inventory (0)`
  - `No workspace windows detected.`
  - `No raw windows from EnumWindows.`
- Obwohl VS Code und mehrere Terminals sichtbar offen waren.

## Root Cause

Der kritische Defekt war ein Contract-Fehler im IPC-Stack:

1. `LayoutModule` gibt bereits `IpcResult<T>` zurueck.
2. `IpcDispatcher` packt jeden Handler automatisch erneut als `IpcResult`.
3. Dadurch wurden Layout-Antworten doppelt verpackt (`{ ok: true, data: { ok: true, data: ... } }`).
4. Der Renderer erwartete nur eine Ebene und interpretierte die Daten als leer/ungueltig.

Erkennbar war das am Debug-Hinweis:
- `strategy=snapshot-no-diagnostic:data,ok`

Das bedeutet: Statt des erwarteten Debug-Snapshots kam ein Objekt mit Schluesseln `ok` und `data`.

## Fix, der den Durchbruch gebracht hat

### 1) IPC-Doppelverpackung entfernen (Layout-Channels)

- Datei: `src/main/backend/ipc/register-ipc.ts`
- Aenderung:
  - Neue Helper-Funktion `unwrapModuleResult(...)`
  - `layout.*`-Handler liefern jetzt reines Payload an den Dispatcher
  - Fehler werden als `AppError` geworfen

Ergebnis: Layout-Daten kommen im Renderer in korrekter Form an.

### 2) Raw-Debug technisch verbreitern

- Datei: `src/main/backend/adapters/window-manager.ts`
- Aenderungen:
  - `EnumDesktopWindows` auf Input-Desktop (`OpenInputDesktop`) plus Fallback auf `EnumWindows`
  - Diagnosedaten pro Snapshot (`strategy`, `sessionId`, `languageMode`, `openInputDesktopError`)
  - Sichtbarkeit/Titel/Bounds-Metadaten pro Fenster
  - Striktere Fehlerbehandlung in PowerShell (`$ErrorActionPreference = 'Stop'`)

### 3) Renderer-Diagnose ausbauen

- Datei: `src/renderer/src/App.tsx`
- Aenderungen:
  - Robustere Snapshot-Normalisierung (legacy/new shape)
  - Anzeige der Diagnosedaten direkt im Modal
  - Anzeige von Backend-Fingerprint (`pid`, `version`, `userDataPath`) zur Instanzverifikation

## Aktueller verifizierter Sollzustand

Beispiel aus funktionierendem Zustand:

- `Window Inventory (6)`
- `Raw windows snapshot: 387`
- `strategy=EnumDesktopWindows session=1 lang=FullLanguage openInputDesktopError=0`

Das bestaetigt:
- Fenster-Erkennung funktioniert.
- Prozess-/Titelbasierte Klassifizierung liefert verwertbare Ergebnisse.
- Main/Renderer laufen gegen dieselbe aktuelle Runtime.

## Debug-Playbook fuer kuenftige Incidents

1. App neu starten und `Manage Layout` oeffnen.
2. `Refresh` + `Show Raw Debug`.
3. Diese drei Zeilen pruefen:
   - `Window Inventory (...)`
   - `Raw windows snapshot: ...`
   - `strategy=... session=... lang=... openInputDesktopError=...`
4. Falls Inventory leer:
   - `strategy=snapshot-no-diagnostic:data,ok` -> erneut IPC-Shape pruefen.
   - `lang=ConstrainedLanguage` -> PowerShell Policy/Language-Restriction pruefen.
   - `openInputDesktopError != 0` -> Desktop/Session-Kontext pruefen.
5. Backend-Fingerprint mit erwarteter Instanz vergleichen:
   - `backend pid=... version=... userData=...`

## Wichtige Lernpunkte

- Immer zuerst raw observability herstellen, dann Klassifizierungsheuristiken anfassen.
- Bei Electron IPC strikt definieren, welche Ebene `IpcResult` baut.
- Ein einziges Shape-Mismatch kann wie ein OS-Problem wirken, obwohl es ein Contract-Problem ist.

## Referenzen

- `src/main/backend/ipc/dispatcher.ts`
- `src/main/backend/ipc/register-ipc.ts`
- `src/main/backend/adapters/window-manager.ts`
- `src/main/backend/services/layout.module.ts`
- `src/renderer/src/App.tsx`
- `src/shared/contracts.ts`

### Externe Referenzen (verifiziert)

- EnumWindows (MS Learn): https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-enumwindows
- EnumDesktopWindows (MS Learn): https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-enumdesktopwindows
- OpenInputDesktop (MS Learn): https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-openinputdesktop
- about_Preference_Variables / `$ErrorActionPreference` (MS Learn): https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_preference_variables?view=powershell-7.5
- PowerShell Language Modes (MS Learn): https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_language_modes?view=powershell-7.5
