# Evaluierungs- und Debugging-Report: Window Layout Management

**Datum:** 28. Februar 2026
**Thema:** Analyse der aufgetretenen Fehler bei der Fenster-Positionierung und Konzept für ein "Layout Manager" Redesign.

---

## 1. Aktuelle Problematik (Status Quo)

Die Implementierung der "Save & Load Layout"-Funktionalität mittels Win32 API und PowerShell hat im ersten Prototyp gravierende Zuverlässigkeitsprobleme aufgezeigt. Die folgenden Verhaltensweisen wurden vom Nutzer dokumentiert:

1. **Positions- und Größenverlust bei VS Code:**
   * VS Code Instanzen werden beim Klick auf "Load Layout" zwar über den Connector hochgefahren beziehungsweise geöffnet, allerdings schlägt die Neu-Ausrichtung (Verschieben auf gespeicherte `Bounds`) fehl. Das Fenster landet auf einer Standardposition.
2. **Ignorierte oder duplizierte Terminals (Shell-Instanzen):**
   * Obwohl beim Speichern beispielsweise zwei Terminals geöffnet und verortet waren, wird beim Laden teilweise nur eines wiederhergestellt und korrekt verschoben, oder das andere Fenster fehlt bzw. reagiert nicht auf die `SetWindowPos`-Aufrufe.
3. **Blindes Prozess-Management & "Orphaned Windows":**
   * Wird ein Terminal vor dem Neu-Laden des Layouts vom Nutzer geschlossen, öffnet die "Load"-Logik blindlings neue Shells nach. Dabei geht der Überblick verloren, welche Shell-Instanz eigentlich zu welchem Fenster-Layout gehört.

## 2. Technische Ursachen-Analyse

Die Probleme der anfänglichen Machbarkeitsstudie manifestieren sich auf technischer Ebene aus folgenden Gründen:

* **Titel-basierte Zuordnung (String-Matching) ist unzuverlässig:**
  * VS Code ändert seinen Fenstertitel extrem dynamisch, je nach aktuell geöffneter Datei (z.B. `package.json - WorkspaceName [Dev Container] - Visual Studio Code`). Das Windows-Tooling sucht nach simplen Teil-Strings. Bis VS Code nach dem Start den richtigen String im `.Title` des Fensters darstellt, vergeht so viel Zeit, dass die Schleife über `EnumWindows` auf einen Time-out läuft oder daneben greift.
* **Fehlender Link zwischen Prozess-ID (PID) und Window-Handle (HWND):**
  * `LayoutModule` feuert `x` mal hintereinander den IPC Command `workspace.connectShell()` in Richtung Electron-Node. Das Node.js Child-Process-Management startet die PIDs, weiß aber absolut nicht, welches Fenster (`IntPtr` in C#) am Ende zu welchem Terminal gehört. Dadurch probiert das Win32-Script später wahllos alle Terminals, die zufällig "Workspace: XY" heißen, mit Layout-Parametern vollzustopfen.
* **Fehlendes State-Tracking:**
  * Das Backend speichert schlicht einen JSON-String ab. Es weiß nicht aktiv (`Live-Tracking`), wann ein Shell-Fenster zwischenzeitlich vom Nutzer händisch per "X" geschlossen wurde.

---

## 3. Zukünftige Zielsetzung: "Layout Manager" UI

Um diese Probleme strukturell zu lösen, muss die Funktionalität aus der "Blackbox" in eine offene, steuerbare Benutzeroberfläche gehoben werden.

Statt der bisherigen simplen Action-Buttons (`Save` / `Load`) implementieren wir in der Zukunft einen **"Manage Layout Preset"**-Button. Dieser öffnet ein dediziertes Konfigurations-Menü.

### Funktionale Anforderungen des neuen Dashboards:

1. **Live-Fenster-Tracking (Inventory):**
   * Das Dashboard zeigt eine Live-Liste aller Fenster (Terminals & Editoren), die *im Moment* dem Workspace zugeordnet sind.
   * *Status:* Z.B. "2 Terminals aktiv", "1 VS Code identifiziert".
2. **Visuelles Feedback & Identifikation:**
   * Der Nutzer sieht die PIDs oder internen Fenster-IDs (Handles) und ihre momentane Verortung (X/Y-Achsen, Auflösung).
   * **Highlight-Feature:** Ein Klick in der UI lässt das zugehörige Fenster auf dem Windows-Desktop z.B. gelb aufblinken (`FlashWindow` Win32 API), damit man exakt weiß: "Das ist Terminal Nr. 1".
3. **Granulares Speichern (Layout Composition):**
   * Im Menü kann der Nutzer aktiv Häkchen setzen: "Welches aktuell geöffnete Terminal möchte ich dem Preset hinzufügen?".
   * Wenn ein Fenster geschlossen (`hook` / Polling) wird, aktualisiert sich die Anzeige.
4. **Intelligentes Load-Mapping:**
   * Beim Neuladen bekommt die UI zurückgemeldet, wie viele Terminals bereits offen sind und bindet diese aktiv ein, bevor sie unnötigerweise blind "neue PIDs" spammed.

### Technologischer Ausblick
Für diese Implementierung muss das Backend (C#/PowerShell oder C++ Native Addon) deutlich intelligenter mit Node.js kommunizieren. Wir dürfen Fenster nicht mehr nur nach `Title` filtern, sondern müssen den Parent-Prozess-Baum (die Rückgabe von `child_process.spawn()`) verfolgen und deren `MainWindowHandle` überwachen.
