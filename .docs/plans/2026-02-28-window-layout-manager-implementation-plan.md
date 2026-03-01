# Implementation Plan: Window Layout Manager (Multi-Preset)

Erstellt: 2026-02-28
Status: Draft
Quelle: `specs/window-layout-management/spec.md` v2.0.0

## Ziel

Die bestehende Save/Load-Implementierung wird durch einen Layout Manager ersetzt, der mehrere Presets pro Workspace, ein sichtbares Window Inventory und einen robusten Load-Flow mit automatischem Start fehlender Fenster bietet.

## Scope (v1)

- Fenstertypen: `vscode`, `shell`
- Plattform: Windows
- Backend-Fenstersteuerung: PowerShell + Win32 (`Add-Type`)
- Kein neuer C++ Native Node Dependency-Pfad

## Arbeitspakete

### 1. Datenmodell und Persistenz

1. Neue Migration anlegen (`0003_layout_presets.sql`):
- `layout_presets` Tabelle (id, workspace_id, name, slots_json, created_at, updated_at)
- eindeutiger Name pro Workspace (`UNIQUE(workspace_id, name)`)

2. Repository-Layer erweitern:
- `WorkspaceRepository`: Methoden fuer Preset-Liste, Save/Upsert, Delete
- Neue Typen fuer `LayoutPresetRecord`

3. Bestehendes `layout_preset_json` (falls vorhanden) migrierbar halten:
- einmaliger Mapping-Pfad in `layout.module` oder Migrationsschritt

### 2. Shared Contracts und IPC

1. `src/shared/contracts.ts` erweitern:
- `WindowKind`, `LayoutSlot`, `LayoutPreset`, `WindowInventoryEntry`, `LayoutLoadResult`
- neue IPC-Kanaele:
  - `layout.inventory`
  - `layout.preset.list`
  - `layout.preset.save`
  - `layout.preset.delete`
  - `layout.preset.load`

2. `src/preload/index.ts` API-Bridge erweitern fuer neue Layout-Methoden.

3. `register-ipc.ts` um neue Layout-Dispatcher erweitern.

### 3. Backend: Layout Manager Service

1. Neues Modul `layout-manager.module.ts` implementieren:
- `inventory(workspaceId)`
- `listPresets(workspaceId)`
- `savePreset(workspaceId, input)`
- `deletePreset(workspaceId, presetId)`
- `loadPreset(workspaceId, presetId)`

2. Load-Algorithmus deterministisch umsetzen:
1. Workspace starten falls noetig
2. Inventory lesen
3. vorhandene Fenster auf Slots mappen
4. fehlende Slots durch `connect`/`connectShell` fuellen
5. Inventory neu lesen
6. final mappen und `SetWindowPos` anwenden
7. `LayoutLoadResult` zurueckgeben

3. Fehlerfaelle sauber klassifizieren (`ValidationError`, `IntegrationError`, `RuntimeError`).

### 4. Backend: Window Tracking Adapter

1. `window-manager.ts` refactoren in zwei Ebenen:
- Inventory-Ermittlung (`enumerateWindows`)
- Positionierung (`applyBounds`)

2. Identitaetsstrategie einfuehren:
- primaer PID/HWND-basierte Runtime-Referenz
- Titel nur als Fallback-Heuristik

3. Windows-spezifische Hilfsfunktionen kapseln:
- optionales `highlightWindow(runtimeId)` fuer spaeteren UI-Usecase

### 5. Frontend: Manage Layout Presets UI

1. Neue UI fuer Layout Manager oeffnen (Modal oder Side Panel).

2. In der UI darstellen:
- Preset-Liste
- vorselektiertes erstes Preset falls keines aktiv
- Inventory-Liste mit Typ + Position + Zuordnungsstatus

3. Aktionen:
- Preset speichern/aktualisieren
- Preset loeschen
- Preset laden

4. Load-Ergebnis visualisieren:
- Slot-Status (`mapped`, `spawned`, `failed`)
- klare Fehlermeldungen pro Slot

### 6. Rueckwaertskompatibilitaet und Aufraeumen

1. Alte IPCs `layout.save` und `layout.load` als deprecated markieren oder entfernen (entscheidungsabhaengig).
2. Alte UI-Buttons `Save Layout`/`Load Layout` durch `Manage Layout Presets` ersetzen.
3. Alte Einzelfeldlogik (`layoutPreset`) im Frontend und Backend bereinigen.

### 7. Tests

1. Unit-Tests (`test/unit/layout-manager.module.test.ts`):
- Preset CRUD
- Deterministischer Load-Flow
- Auto-Start fehlender Fenster
- Fehlerszenarien bei Timeout/fehlendem Fenster

2. Contract-Tests (`test/contract/ipc-contracts.test.ts`):
- neue Layout-IPC Kanaele und Payloads

3. Integration-Tests (Windows-nah, soweit moeglich gemockt):
- Mapping bei mehreren Shell-Slots
- Neuinventarisierung nach Spawn

4. Manuelle Tests:
- 2+ Shell-Fenster speichern, Load, Positionen verifizieren
- Ein Fenster vor Load schliessen, Auto-Reopen verifizieren
- Preset-Wechsel zwischen mehreren Presets

## Reihenfolge (empfohlen)

1. Migration + Repository
2. Contracts + IPC + Preload
3. Layout Manager Modul
4. Window Adapter Refactor
5. Frontend Manager UI
6. Test-Suite + Cleanup

## Definition of Done

- Spec v2.0.0 ist technisch umgesetzt.
- Mehrere Presets pro Workspace funktionieren stabil.
- Fehlende Fenster werden beim Load automatisch gestartet.
- Load-Ergebnis ist fuer Nutzer transparent.
- Bestehende Tests laufen, neue Tests decken Kernlogik ab.

## Risiken und Mitigation

- Risiko: Timing bei VS Code Start
- Mitigation: Retry-Loop mit klaren Timeouts und Result-Status pro Slot

- Risiko: Ungenaue Zuordnung mehrerer Shells
- Mitigation: Slot-basierte Zuordnung mit stabiler Reihenfolge plus Runtime-Merkmale

- Risiko: DB-Migration auf bestehende Installationen
- Mitigation: Migration idempotent gestalten und Legacy-Feld nur kontrolliert zurueckbauen

