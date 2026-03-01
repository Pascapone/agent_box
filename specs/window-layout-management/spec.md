---
id: window-layout-management
title: Window Layout Manager (Preset-based, Multi-Layout)
status: draft
owner: platform-team
created: 2026-02-28
updated: 2026-02-28
version: 2.1.0
scope: feature
tags:
  - product
  - workspace
  - layout
  - windows
  - ux
  - presets
parents:
  - core-product-spec
children: []
depends_on:
  - core-product-spec
used_by: []
index: specs/index.md
---

# Window Layout Manager (Preset-based, Multi-Layout)

## 1. Kontext

Nutzer arbeiten pro Workspace typischerweise mit einer VS Code Instanz und mehreren Connect-Shell Fenstern. Die aktuelle Save/Load Loesung ist fehleranfaellig, weil sie Fenster primaer ueber Titel-Strings zuordnet und beim Laden blind neue Prozesse startet. Das fuehrt zu unklaren Zuordnungen, unvollstaendigen Restores und schlechter Transparenz.

Der neue Layout Manager macht Fensterzuordnung sichtbar, speichert mehrere Presets pro Workspace und laedt ein Preset deterministisch mit nachvollziehbarem Ergebnis.

## 2. Ziele

- Mehrere Layout-Presets pro Workspace unterstuetzen.
- Layout-Zuordnung fuer Nutzer sichtbar machen (Fenster-Inventar, Typ, Position, Zuordnung zum Preset).
- Fehlende Fenster beim Load automatisch starten und danach korrekt positionieren.
- Technisch robuste Zuordnung mit stabiler Runtime-Identitaet statt reinem Titel-Matching.
- Architektur erweiterbar halten, damit spaeter weitere Fenstertypen integriert werden koennen.

## 3. Nicht-Ziele

- Kein globales Default-Preset durch das System.
- Kein Autosave bei jeder Fensterbewegung.
- Kein Support fuer andere Plattformen als Windows.
- Keine weiteren Fenstertypen in v1 des Layout Managers (nur VS Code und Connect Shell).

## 4. Glossar

| Begriff | Definition |
|---------|------------|
| Window Inventory | Laufzeitliste aller derzeit erkannten und dem Workspace zuordenbaren Fenster. |
| Layout Preset | Benannte Sammlung von Fenster-Slots mit gespeicherten Bounds. |
| Slot | Semantischer Platzhalter innerhalb eines Presets (z. B. `shell-1`, `shell-2`, `vscode-main`). |
| Runtime Mapping | Zuordnung von gespeicherten Slots zu aktuell offenen oder neu gestarteten Fenstern beim Laden. |
| Win32 API | Windows API zur Fenstersteuerung (`EnumWindows`, `GetWindowRect`, `SetWindowPos`, optional `FlashWindow`). |

## 5. Anforderungen

### R1 - Layout Manager UI

- Die Workspace-UI bietet eine Aktion `Manage Layout Presets`.
- Beim Oeffnen zeigt der Manager:
  - vorhandene Presets des Workspaces,
  - Window Inventory (erkannte VS Code und Shell Fenster),
  - aktuelle Zuordnungen zwischen Inventar und Preset-Slots.
- Fuer Load muss immer ein bestehendes Preset ausgewaehlt sein.
- Wenn kein Preset ausgewaehlt wurde, ist beim Oeffnen des Managers automatisch das erste Preset in der Liste vorselektiert.

### R2 - Mehrere Presets pro Workspace

- Pro Workspace koennen mehrere benannte Presets gespeichert werden.
- Ein Speichervorgang schreibt ein neues Preset oder aktualisiert ein bestehendes Preset.
- Pro Preset werden nur vom Nutzer ausgewaehlte Fenster-Slots gespeichert.

### R3 - Unterstuetzte Fenstertypen und Erweiterbarkeit

- In v1 werden `vscode` und `shell` unterstuetzt.
- Das Datenmodell muss fenstertyp-erweiterbar sein, ohne bestehende Presets zu brechen.
- Typ-spezifische Erkennungsregeln sind kapselbar (strategiebasiert).

### R4 - Stabile Fensterzuordnung

- Fensterzuordnung darf nicht primaer auf volatilem Titel-String-Matching beruhen.
- Der Loader verwendet eine Runtime-Zuordnung mit:
  - Fenstertyp,
  - Slot-Index oder Slot-ID im Preset,
  - Runtime-Infos (z. B. PID/HWND, sofern verfuegbar).
- Titel-Matching ist nur Fallback-Heuristik.

### R5 - Save-Flow

- Save basiert auf dem aktuellen Window Inventory.
- Der Nutzer waehlt im Manager explizit, welche Fenster in das Preset aufgenommen werden.
- Gespeichert werden pro Slot mindestens:
  - `kind`,
  - `slotId`,
  - `bounds` (`left`, `top`, `width`, `height`),
  - `captureMeta` (optionale Diagnosefelder, z. B. Titel-Snapshot).

### R6 - Load-Flow

- Der Load-Flow pro Preset ist deterministisch:
1. Workspace sicherstellen (`running`).
2. Runtime Inventory lesen.
3. Bereits offene Fenster auf Slots mappen.
4. Fehlende Fenster automatisch starten (`Connect` fuer VS Code, `Connect Shell` fuer Shell-Slots).
5. Neu gestartete Fenster erneut inventarisieren und mappen.
6. `SetWindowPos` auf alle erfolgreich gemappten Slots anwenden.
- Fehlende Fenster werden automatisch geoeffnet, ohne Bestaetigungsdialog.
- Das Ergebnis des Loads wird mit Status pro Slot zur UI zurueckgegeben.

### R7 - Live Tracking und Transparenz

- Der Manager zeigt live, welche Fenster aktuell offen sind und ob sie einem Slot zugeordnet sind.
- Wenn ein Fenster waehrend der Session geschlossen wird, aktualisiert sich der Inventory-Status.
- Optionales Highlight eines Fensters vom Manager aus ist unterstuetzt (z. B. Flash).

### R8 - Technischer Ansatz

- Die Win32-Interaktion erfolgt unter Windows ueber PowerShell + `Add-Type` (`user32.dll`).
- Es werden keine neuen C++ Node Native Dependencies eingefuehrt.

### R9 - Diagnostik und Beobachtbarkeit

- Der Layout Manager muss eine Rohdiagnose fuer Fenster-Inventarisierung bereitstellen.
- Die Rohdiagnose enthaelt:
  - Rohfensterliste (inkl. Prozessname, Titel, PID, HWND, Bounds),
  - Diagnosemetadaten (`strategy`, `sessionId`, `languageMode`, `openInputDesktopError`).
- Die Rohdiagnose muss im UI sichtbar sein, damit "keine Fenster gefunden" in "OS liefert nichts" vs. "Filter/Klassifizierung falsch" getrennt analysiert werden kann.

### R10 - Workspace-spezifisches Runtime-Tracking

- Fenster, die ueber die Workspace-Aktionen gestartet werden (`Connect`, `Connect Shell`), muessen als "managed windows" fuer den Workspace getrackt werden.
- Der Inventory-View im Manager muss zwischen
  - allen erkannten Fenstern und
  - workspace-managed Fenstern
  unterscheiden koennen.
- Preset-Speicherung soll standardmaessig auf workspace-managed Fenstern basieren, um Rauschen durch fremde Fenster zu vermeiden.

### R11 - Bulk-Aktion "Close All Managed Windows"

- Der Layout Manager bietet eine Aktion zum Schliessen aller getrackten Fenster eines Workspaces.
- Die Aktion muss nur workspace-managed Fenster schliessen, nicht globale fremde Fenster.
- Das Ergebnis wird pro betroffenem Fenster rueckgemeldet (`closed`, `not_found`, `failed`).

## 6. Akzeptanzkriterien

- AC1: Nutzer kann mindestens zwei Presets pro Workspace anlegen und wieder laden.
- AC2: Beim Oeffnen des Managers ist immer ein vorhandenes Preset vorselektiert (erstes Element), falls noch keines aktiv ausgewaehlt wurde.
- AC3: Load eines Presets startet fehlende VS Code/Shell Fenster automatisch.
- AC4: Nach Load sind alle erfolgreich gemappten Slots an ihren gespeicherten Bounds.
- AC5: UI zeigt fuer jeden Slot den Load-Status (`mapped`, `spawned`, `failed`) an.
- AC6: Das System verwendet keine neuen C++ Native Dependencies fuer Fenstersteuerung.
- AC7: UI zeigt Rohdiagnose und Diagnosemetadaten (`strategy`, `sessionId`, `languageMode`, `openInputDesktopError`) fuer Inventory.
- AC8: Preset-Save kann auf workspace-managed Fenster eingeschraenkt werden, sodass fremde Fenster nicht standardmaessig im Preset landen.
- AC9: Nutzer kann alle workspace-managed Fenster ueber eine Bulk-Aktion schliessen; Resultat pro Fenster wird transparent angezeigt.

## 7. Schnittstellen & Vertraege

### 7.1 IPC-Kanaele (Electron)

- `layout.inventory`: `(workspaceId: string) => Promise<IpcResult<WindowInventoryEntry[]>>`
- `layout.debug.rawWindows`: `(workspaceId: string) => Promise<IpcResult<RawWindowDebugSnapshot>>`
- `layout.preset.list`: `(workspaceId: string) => Promise<IpcResult<LayoutPresetSummary[]>>`
- `layout.preset.save`: `(workspaceId: string, input: SaveLayoutPresetInput) => Promise<IpcResult<LayoutPreset>>`
- `layout.preset.delete`: `(workspaceId: string, presetId: string) => Promise<IpcResult<{ presetId: string }>>`
- `layout.preset.load`: `(workspaceId: string, presetId: string) => Promise<IpcResult<LayoutLoadResult>>`
- `layout.managedWindows.closeAll` (neu): `(workspaceId: string) => Promise<IpcResult<LayoutCloseAllResult>>`

## 8. Datenmodell & Zustaende

### 8.1 Erweiterung des Workspace-Modells

```typescript
interface WindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

type WindowKind = 'vscode' | 'shell'; // erweiterbar

interface LayoutSlot {
  slotId: string; // z. B. "vscode-main", "shell-1"
  kind: WindowKind;
  bounds: WindowBounds;
  captureMeta?: {
    titleSnapshot?: string;
    capturedAt?: string;
  };
}

interface LayoutPreset {
  id: string;
  name: string;
  slots: LayoutSlot[];
  createdAt: string;
  updatedAt: string;
}

interface Workspace {
  // ... Felder aus core-product-spec ...
  layoutPresets?: LayoutPreset[];
}

interface WindowInventoryEntry {
  runtimeId: string; // z. B. "pid:1234#hwnd:5678"
  kind: WindowKind;
  pid?: number;
  hwnd?: string;
  title?: string;
  bounds: WindowBounds;
  source?: "managed" | "discovered";
}

interface LayoutLoadResult {
  presetId: string;
  slotResults: Array<{
    slotId: string;
    status: 'mapped' | 'spawned' | 'failed';
    runtimeId?: string;
    reason?: string;
  }>;
  startedCounts: {
    vscode: number;
    shell: number;
  };
}

interface RawWindowDebugDiagnostic {
  count: number;
  strategy: string;
  sessionId?: number;
  languageMode?: string;
  openInputDesktopError?: number;
}

interface RawWindowDebugSnapshot {
  entries: RawWindowDebugEntry[];
  diagnostic: RawWindowDebugDiagnostic;
}

interface WorkspaceManagedWindow {
  workspaceId: string;
  runtimeId: string;
  kind: WindowKind;
  pid?: number;
  hwnd?: string;
  startedBy: "connect" | "connectShell";
  trackedAt: string;
}

interface LayoutCloseAllResult {
  workspaceId: string;
  results: Array<{
    runtimeId: string;
    status: "closed" | "not_found" | "failed";
    reason?: string;
  }>;
}
```

### 8.2 Zustandsmodell pro Slot (Load)

- `pending` -> `mapped` (bestehendes Fenster zugeordnet)
- `pending` -> `spawned` (Fenster musste gestartet werden und wurde danach zugeordnet)
- `pending` -> `failed` (keine zuordenbare Instanz innerhalb Timeout)

## 9. Constraints

- Windows-only (PowerShell + Win32 API).
- Weiterhin keine C++ Native Node Dependencies fuer dieses Feature.
- Load bleibt timing-abhaengig; Retry/Timeout-Logik ist Pflicht.

## 10. Risiken

- Risiko 1: VS Code Fenster erscheinen spaet oder mit veraendertem Titel.
  - Mitigation: PID/HWND-orientiertes Mapping, Titel nur als Fallback.
- Risiko 2: Mehrere gleichartige Fenster (mehrere Shells) werden falsch auf Slots gelegt.
  - Mitigation: Slot-basierter Mapping-Algorithmus mit stabiler Reihenfolge und Ergebnisreport.
- Risiko 3: Monitor-Setup aendert sich zwischen Save und Load.
  - Mitigation: Save erneut anbieten, und out-of-bounds Korrektur im Loader vorsehen.

## 11. Offene Punkte

- Exakter Persistenzort fuer `WorkspaceManagedWindow` (DB-Tabelle vs. in-memory + recovery) finalisieren.
- Prozess-/Fenster-Lifecycle fuer VS Code robust definieren (Parent/Child-Process, verzagerte HWND-Verfuegbarkeit).

