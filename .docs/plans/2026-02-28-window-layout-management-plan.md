# Window Layout Management (Save & Load Setup) - Implementation Plan

Dieses Feature fuegt "Save Layout" und "Load Layout" Funktionalitaet fuer jeden Workspace hinzu.

## User Review Required

- **PowerShell vs C# ffi-napi:** Wir setzen wie besprochen auf PowerShell (`Add-Type`), um C++ Build-Abhaengigkeiten im Electron-Backend zu vermeiden.
- Ist der UI-Flow (Buttons in der Workspace-Tabelle) so in Ordnung?

## Proposed Changes

### Database Layer (SQLite)

- **[MODIFY] `src/main/backend/persistence/database.ts`**
  - Neue Migration `0003_workspace_layout.sql` hinzufuegen.
  - Spalte `layout_preset_json TEXT` (nullable) zur Tabelle `workspaces` hinzufuegen.

- **[MODIFY] `src/main/backend/repositories/types.ts`**
  - `WorkspaceRecord` Interface um das Feld `layoutPreset: string | null` erweitern.

- **[MODIFY] `src/main/backend/repositories/workspace.repository.ts`**
  - `WorkspaceInsert` aktualisieren (optionales `layoutPreset` Feld).
  - SQL Queries (INSERT, SELECT) in `create`, `list`, `getById`, `getByName`, `map` um `layout_preset_json` erweitern.
  - Neue Methode `updateLayout(id: string, layoutJson: string): WorkspaceRecord` hinzufuegen.
  - Neue Methode `getLayout(id: string): string | null` hinzufuegen.

### Shared Contracts

- **[MODIFY] `src/shared/contracts.ts`**
  - `WindowBounds` und `WindowSetup` Interfaces exportieren.
  - `Workspace` Interface um `layoutPreset?: WindowSetup[]` erweitern.
  - `IpcChannel` Typ um `layout.save` und `layout.load` erweitern.
  - `IpcApi` Interface um Methode `layout: { save: (id: string) => Promise<IpcResult<void>>, load: (id: string) => Promise<IpcResult<void>> }` erweitern.

### Backend Services & Adapters

- **[NEW] `src/main/backend/adapters/window-manager.ts`**
  - Neue Klasse `WindowManager`, die PowerShell-Skripte ausfuehrt.
  - Methode `saveLayout(workspaceName: string, vscodeTitlePart: string): Promise<WindowSetup[]>`: Skript, das per `EnumWindows` und `GetWindowRect` die exakten Koordinaten der Fenster abfragt.
  - Methode `loadLayout(workspaceName: string, vscodeTitlePart: string, layout: WindowSetup[]): Promise<void>`: Skript, das Asynchron (Pollen) wartet, bis Fenster gezeichnet wurden und dann `SetWindowPos` anwendet.

- **[MODIFY] `src/main/backend/adapters/shell-connector.ts`**
  - Den uebergebenen PowerShell Parameter so modifizieren, dass der Titel exakt `Workspace: <WorkspaceName>` lautet (`$host.ui.RawUI.WindowTitle = ...`).

- **[NEW] `src/main/backend/services/layout.module.ts`**
  - Neue Modulklasse, welche `WorkspaceRepository` und `WindowManager` nutzt.
  - `save(workspaceId: string)`: Holt Workspace-Namen, ruft `WindowManager.saveLayout` auf, und speichert in DB per `updateLayout`.
  - `load(workspaceId: string)`: Holt Layout aus DB. Wenn Container gestoppt ist, startet sie ihn erst. Ruft Connect und Connect Shell auf. Uebergibt an `WindowManager.loadLayout`, welches die Positionen korrigiert.

- **[MODIFY] `src/main/backend/ipc/register-ipc.ts`**
  - Instanziieren von `WindowManager` und `LayoutModule`.
  - Registrieren der IPC-Ziele `layout.save` und `layout.load`.

### Frontend Component (UI)

- **[MODIFY] `src/renderer/src/pages/WorkspacesPage.tsx`**
  - Neue Actions "Save Layout" und "Load Layout" in der Render-Methode fuer Workspaces im Status 'running' oder 'stopped' definieren.
  - "Load Layout" Button soll deaktiviert sein, wenn der Workspace `row.layoutPreset` nicht gesetzt hat oder leer ist.

### IPC Bridge (Preload)

- **[MODIFY] `src/preload/index.ts`**
  - Bridge API `window.api.layout` hinzufuegen: `save` und `load` mit `ipcRenderer.invoke`.

## Verification Plan

### Automated Tests
- **Backend Unit-Test (`test/unit/layout-module.test.ts`) [NEW]**:
  - Testet, dass `LayoutModule.save` den Window-Manager aufruft und das Ergebnis in SQLite persistiert.
  - Testet, dass `LayoutModule.load` das Setup aus der SQLite ausliest und den Window-Manager zum Wiederherstellen beauftragt.

### Manual Verification
- **Test-Ablauf:**
  1. App starten und einen Workspace kreieren.
  2. "Connect" und "Connect Shell" klicken.
  3. Die beiden Fenster auf dem Monitor manuell anordnen (z.B. nebeneinander).
  4. In der Workspace-Liste auf "Save Layout" klicken. Bestaetigungston/Toast abwarten.
  5. Fenster schliessen und Workspace stoppen.
  6. Auf "Load Layout" in der Workspace-Liste klicken.
  7. **Erwartet:** Workspace startet, VS Code oeffnet sich, Shell oeffnet sich, beide Fenster bewegen sich automatisch an die exakt gespeicherten Positionen.
