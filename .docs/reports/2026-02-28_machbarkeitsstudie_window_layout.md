# Machbarkeitsstudie: Window Layout Management (Connect Setup Save & Load)

## 1. Zielsetzung
Die Evaluierung der technischen Machbarkeit zum Speichern und Wiederherstellen der Fensteranordnung (Position, Größe, Monitor) von externen Anwendungen (VS Code und Windows PowerShell), die über die Agent in a Box App gestartet wurden ("Connect" und "Connect Shell"). Das Ziel ist ein "Save Setup" und "Load Setup" Feature.

## 2. Technische Ausgangslage
- **Umgebung**: Windows only, Electron + Node.js Backend.
- **VS Code**: Wird im Backend über `child_process.spawn` als `Code.exe --new-window --remote ...` aufgerufen.
- **Shell**: Wird über `powershell.exe` mit einem Command Launcher aufgerufen.
- **Problem**: Electron besitzt standardmäßig keine APIs, um Fremdfenster (die nicht zur Electron-App selbst gehören) auf Betriebssystemebene zu modifizieren oder deren Koordinaten auszulesen.

## 3. Lösungsansätze & Machbarkeit

Die Steuerung dieser fremden Fenster ist auf Windows **machbar, effizient und ohne zusätzliche native Node.js-Abhängigkeiten** (wie `ffi-rs` / `ffi-napi`, welches oft für Build-Probleme sorgt) umsetzbar.

### 3.1 Der Win32 API + PowerShell Ansatz (Empfohlen)
PowerShell bietet über das `Add-Type` Cmdlet die Möglichkeit, C#-Code und damit direkte Aufrufe an die Win32 API (`user32.dll`) zur Laufzeit zu kompilieren.
- **Speichern (GetWindowRect)**: Ein von Node gestartetes PowerShell-Skript ruft die Funktion `EnumWindows` auf, filtert die gewünschten Fenster anhand ihrer Titel und ruft mit `GetWindowRect` deren exakte Bildschirmkoordinaten ab. Die Daten werden per JSON an die Electron-App zurückgegeben.
- **Laden (MoveWindow / SetWindowPos)**: Die Electron-App speichert die Positionen in SQLite. Beim Klick auf "Load Setup" werden VS Code und die Shells gestartet. Anschließend pollt ein weiteres PowerShell-Skript kurz nach den neu aufgetauchten Fenstern und setzt sie exakt auf die gespeicherten Koordinaten.

### 3.2 Fenster Identifikation (Das Zuordnungsproblem)
Um zu wissen, welches Fenster zu welchem Workspace gehört:
- **VS Code**: Das Fenster-Titel-Format von VS Code enthält in der Regel Indikatoren (wie den Workspace-Namen oder "[Dev Container]"). Wir können Windows gezielt nach diesen Titeln filtern.
- **PowerShell (Connect Shell)**: Standardmäßig haben diese Fenster den Titel "Windows PowerShell". Dies ist schwer zuzuordnen. **Lösung**: Beim Starten der Shell in `ShellConnector` injizieren wir einen Befehl, der den Titel ändert: `$host.ui.RawUI.WindowTitle = 'Workspace: <Name>'`. Dadurch wird die Fensterzuordnung trivial.

## 4. Architekturentwurf (Daten & Ablauf)

**Datenstruktur (SQLite)**:
```json
{
  "setupName": "Focus Mode",
  "windows": [
    {
      "type": "vscode",
      "workspaceName": "agent-in-a-box",
      "bounds": { "left": 0, "top": 0, "width": 1920, "height": 1080 }
    },
    {
      "type": "shell",
      "workspaceName": "agent-in-a-box",
      "bounds": { "left": 1920, "top": 0, "width": 800, "height": 600 }
    }
  ]
}
```

**Workflow "Load Setup"**:
1. Lade Setup aus DB.
2. Für jede Konfiguration: Starte Container (falls gestoppt).
3. Führe jeweilige Connect-Befehle aus (`VSCodeConnector.connect`, `ShellConnector.connect`).
4. Warte asynchron ~2-5 Sekunden, bis die Fenster vom OS gezeichnet wurden.
5. Führe PowerShell-Skript mit den Target-Bounds und Ziel-Titeln aus, welches die Fenster verschiebt (`SetWindowPos`).

## 5. Komplexität & Aufwand

* **Komplexität**: Mittel.
* **Herausforderungen**:
  * Timing-Probleme (VS Code benötigt manchmal etwas Zeit zum Starten). Ein Retry-Mechanismus im Skript (z.B. 10 Sekunden lang auf Fenster warten) ist notwendig.
  * Multi-Monitor und DPI-Skalierung auf Windows können dazu führen, dass Positionen minimal abweichen. Das Win32 API operiert meist in echten Pixeln.
* **Aufwand**: Etwa 1 bis 2 Tage für die Implementierung der Backend-Skripte (Save/Restore), die Integration in die SQLite Datenbank und die UI-Buttons.

## Fazit
Das Feature ist technisch gut realisierbar und erzeugt keinen unerwünschten Overhead (keine externen C++ Module). Durch geschickt eingesetzte PowerShell-Wrapper kann die volle Kontrolle über die Fenster-Layouts erlangt werden.
