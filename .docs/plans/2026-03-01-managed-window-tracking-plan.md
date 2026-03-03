# Plan: Workspace-gebundenes Tracking fuer Terminal- und VSCode-Instanzen

## Ziel

Fenster, die ueber `Connect` und `Connect Shell` gestartet werden, werden pro Workspace als `managed windows` getrackt. Der Layout-Manager kann dadurch sauber zwischen `managed` und `discovered` unterscheiden, Presets standardmaessig auf managed Fenster speichern und eine Bulk-Aktion zum Schliessen aller managed Fenster anbieten.

## Entscheidungen

- Persistenz in SQLite (`workspace_managed_windows`), nicht in-memory.
- Fensterzuordnung event-nah ueber Delta-Scan (vor/nach Connect) statt primar ueber Titel.
- Inventory-Default im UI ist `managed only`, mit Umschalter auf `all discovered`.

## Umsetzung

1. Contracts und IPC erweitern:
   - `WindowInventoryEntry.source`
   - `layout.inventory` mit optionalem `scope`
   - `layout.managedWindows.closeAll`
   - neue Ergebnis-/Tracking-Typen
2. Migration und Repository:
   - neue Tabelle `workspace_managed_windows`
   - Repository-Methoden fuer Upsert, List, Touch, State-Updates
3. Connect-Tracking:
   - `workspace.connect`/`workspace.connectShell` machen vor/nach Snapshot
   - neue Fenster werden als managed persistiert
4. Layout-Scoping:
   - Inventory liefert je nach Scope managed-only oder all
   - Entries markieren Quelle (`managed`/`discovered`)
5. Bulk-Close:
   - neue Layout-Aktion schliesst nur managed Fenster
   - pro Fensterstatus: `closed | not_found | failed`
6. UI:
   - Scope-Toggle
   - Default-Selektion auf managed Fenster
   - Button + Ergebnisanzeige fuer `Close All Managed Windows`
7. Tests/Validierung:
   - Unit-Tests fuer Scoping und Bulk-Close
   - Typecheck und Spec-Validierung

## Akzeptanz

- Preset-Speicherung nimmt standardmaessig keine fremden Fenster auf.
- Inventory kann zwischen managed/all umschalten.
- Bulk-Close arbeitet nur auf managed Fenstern und gibt transparente Resultate zurueck.
