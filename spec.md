# Agent in a Box - Spezifikation (v1)

Stand: 2026-02-28
Status: Konsolidierte Produkt- und Design-Spezifikation fuer v1

## 1. Zielbild

Agent in a Box ist eine lokale Desktop-App fuer Entwickler, die isolierte Coding-Workspaces auf Docker-Basis verwaltet.  
Die Workspaces laufen mit hoher Autonomie (inkl. Root-Rechten im Container), waehrend risikoarme Nutzung durch klare Grenzen, Sicherheitsregeln und nachvollziehbares Fehlerverhalten ermoeglicht wird.

Die App fokussiert sich in v1 auf:
- schnelles Erstellen und Verwalten von Workspace-Containern,
- reproduzierbare Verbindung zu VSCode Remote,
- reproduzierbare Verbindung zu einer interaktiven Workspace-Shell (PowerShell-Start + Container-Shell),
- saubere Trennung sensibler MCP-Secrets vom Workspace.

## 2. Scope und Rahmenbedingungen

### 2.1 Plattform und Runtime (v1)

- Plattform: Windows only.
- App-Stack (verbindlich): Electron + Vite + React + TypeScript.
- Container-Runtime: Docker Desktop mit WSL2 only.
- Container-Typ: Linux-basierte Images erlaubt, Windows-Container nicht erlaubt.

### 2.1.1 Electron Security-Rahmen (v1)

- `contextIsolation: true` und `nodeIntegration: false` sind verpflichtend.
- `sandbox: false` ist in v1 eine bewusst dokumentierte Ausnahme, da die aktuelle IPC-Bridge-Architektur andernfalls instabil wird.
- Die Ausnahme ist auf den aktuellen Architekturstand begrenzt und wird fuer spaetere Versionen erneut bewertet.

### 2.2 Nicht-Ziele (v1)

- Kein macOS-/Linux-Support.
- Keine Live-Bind-Mounts lokaler Projektordner in Workspaces.
- Keine Auto-Retry- oder Recovery-Mechanismen.
- Keine verteilte/remote Logging-Infrastruktur.

### 2.3 Entwicklungsrichtlinie: TypeScript und Type Safety (verbindlich)

- Der gesamte produktive App-Code wird in TypeScript umgesetzt (`main`, `preload`, `renderer`, Module, Adapter, Domain-Modelle, IPC-Vertraege).
- JavaScript-Quellcode im `src/`-Bereich ist in v1 nicht zulaessig (ausgenommen Third-Party-Code und Build-Artefakte).
- Type Safety ist ein Kernqualitaetskriterium: `strict`-TypeScript sowie klare, gemeinsame Typen fuer Domain-Modelle, Fehlerobjekte und IPC-Payloads sind Pflicht.
- Grenzstellen (IPC, Docker-CLI-Output, Dateisystem, externe Prozesse) werden immer mit Laufzeitvalidierung abgesichert und danach in explizite Typen ueberfuehrt.
- Ein Feature gilt nur dann als abnahmefaehig, wenn Type-Checks ohne Fehler durchlaufen.

## 3. Delivery in Phasen

### Phase 1: Docker Workspace Infrastructure

- Workspace erstellen, starten, stoppen, loeschen.
- Persistenz der Workspace-Metadaten in lokaler SQLite.
- Safety-Regeln fuer destruktive Aktionen.

### Phase 2: VSCode Server + Connect

- Zentraler VSCode-Server in persistentem Docker-Volume.
- Getrennter `Connect`-Schritt (nicht implizit bei `Start`).
- Lokales Oeffnen einer neuen VSCode-Instanz und Remote-Verbindung.

### Phase 3: MCP Wrapper Container

- Separater lokaler Docker-Container als MCP-Wrapper fuer secret-basierte Tools.
- Secrets im nativen Windows-Secret-Store (Credential Manager / DPAPI).
- Workspaces erhalten nur secret-freie MCP-Konfigurationen.

## 4. Architekturansatz

### 4.1 Prinzip

Hybrid-Ansatz: modularer Monolith fuer v1-Geschwindigkeit, mit frueh eingefuehrten Kern-Interfaces fuer spaetere Erweiterbarkeit.

### 4.2 Kern-Interfaces

- `ContainerRuntime` (v1-Implementierung: Docker Desktop WSL2)
- `IDEConnector` (v1-Implementierung: VSCode)
- `ShellConnector` (v1-Implementierung: Windows PowerShell Launcher; Strategie-basiert erweiterbar)
- `SecretStore` (v1-Implementierung: Windows Credential Manager / DPAPI)

### 4.3 Hauptmodule und Verantwortungen

- `WorkspaceModule`
  - Use Cases: `Create`, `Start`, `Stop`, `Delete`, `Connect`, `ConnectShell`.
  - Enforced Safety (z. B. exakte Namensbestaetigung bei Delete).
  - Orchestriert Runtime, Persistenz und Logging.

- `RuntimeAdapter` (ContainerRuntime)
  - Kapselt Docker-Operationen auf Container/Volume/Image-Ebene.
  - Liefert strukturierte Fehler an Domain/UI.

- `VSCodeConnector` (IDEConnector)
  - Auto-Detection des VSCode-Pfads, optionaler manueller Override.
  - Oeffnet neue lokale VSCode-Instanz fuer Remote-Connect.

- `SettingsModule`
  - Verwalten von Defaults und System-Settings.
  - Docker-Statusanzeige inkl. manuellem Refresh.

- `LoggingModule`
  - App-Log + Workspace-Logs lokal mit 30 Tagen Retention.

- `MCPModule` (ab Phase 3)
  - Verwaltung gespiegelt laufender MCP-Tools im separaten Wrapper-Container.
  - Geheimnisse nur ueber SecretStore, nie direkt im Workspace.

## 5. Workspace-Modell (v1)

### 5.1 Workspace-Eigenschaften

Pflichtfelder:
- `name`
- `base image`

Optionale Felder:
- `ports`
- `environment variables`
- `startup command`

Default-Verhalten bei neuen Workspaces:
- Die App setzt, falls nicht explizit vom Nutzer gesetzt, `HOST=0.0.0.0` und `HOSTNAME=0.0.0.0`.
- Ziel ist ein reibungsloser Zugriff auf Dev-Server ueber freigegebene Ports ohne manuelle `--host`-Flags.

Port-Management ist in v1 Pflichtumfang:
- Port-Mappings werden pro Workspace als Host<->Container Mapping verwaltet.
- Kollisionen werden vor dem Erstellen geprueft:
  - gegen bereits konfigurierte Workspace-Ports,
  - gegen lokal belegte Host-Ports.
- Nicht verfuegbare Ports blockieren `Create` mit handlungsorientierter Fehlermeldung.

### 5.2 Files und Volumes

- Lokaler Ordner-Support in v1 nur als einmaliger Import/Copy beim Erstellen.
- Kein Live-Bind-Mount in v1.
- Volumes werden von der App verwaltet und sind exakt einem Workspace zugeordnet.
- Beim Loeschen eines Workspaces werden Container und zugehoeriges Volume geloescht.

## 6. Lifecycle und User-Flows

### 6.1 Statusmodell

- `stopped`
- `running`
- `error`

### 6.2 Kernaktionen

- `Start`: non-destruktiv.
- `Stop`: non-destruktiv.
- `Delete`: destruktiv, nur mit exakter Workspace-Namensbestaetigung.
- `Connect`: separater Schritt nach `Start`; oeffnet eine neue lokale VSCode-Instanz.
- `Connect Shell`: separater Schritt nach `Start`; oeffnet eine neue lokale PowerShell und verbindet per `docker exec` in eine interaktive Container-Shell.

### 6.3 Operativer Datenfluss (vereinfacht)

1. `Create`
- Eingabe validieren (`name`, `base image`).
- Image pruefen (`inspect`); falls nicht lokal vorhanden, automatisch aus Registry (z. B. Docker Hub) laden (`pull`), danach Linux-Policy pruefen.
- Container + workspace-gebundenes Volume anlegen.
- Optionalen lokalen Ordner einmalig kopieren.
- Metadaten in SQLite persistieren.
- Workspace wird danach standardmaessig automatisch gestartet.

2. `Start`
- Docker-Verfuegbarkeit pruefen.
- Container starten.
- Status auf `running` setzen und Ereignis loggen.
- `Start` bleibt explizit verfuegbar fuer bereits existierende, gestoppte Workspaces.

3. `Connect`
- VSCode-Pfad bestimmen (Auto-Detect/Override).
- Neue lokale VSCode-Instanz mit Remote-Ziel starten.
- Connect-Fehler aendern Containerstatus nicht automatisch.

4. `Connect Shell`
- Lokalen Shell-Launcher auswaehlen (v1: Windows PowerShell).
- Neue lokale PowerShell starten und interaktive Shell im Workspace-Container oeffnen.
- Connect-Fehler aendern Containerstatus nicht automatisch.

5. `Stop`
- Container stoppen.
- Status auf `stopped` setzen und Ereignis loggen.

6. `Delete`
- Exakte Namensbestaetigung pruefen.
- Container + zugeordnetes Volume loeschen.
- Metadaten entfernen.
- Teilfehler transparent ausweisen und loggen.

### 6.4 Tray-First Verhalten (Windows)

- Das Schliessen des Hauptfensters (`X`) beendet die App nicht; das Fenster wird verborgen und die App laeuft im Tray weiter.
- Beim ersten Schliessen pro Sitzung zeigt die App einen einmaligen Tray-Hinweis.
- Tray-Doppelklick und `Hauptfenster oeffnen` erzeugen das Hauptfenster im aktuellen Desktop-Kontext.
- Fuer dieses Restore-Verhalten darf ein bereits offenes Hauptfenster neu erstellt werden; nicht gespeicherte lokale UI-Zwischenzustaende koennen dabei verloren gehen.

## 7. VSCode Server Konzept (Phase 2)

- VSCode Server wird nicht in jedes Basis-Image installiert.
- Stattdessen: zentraler, persistenter Docker-Volume-Ansatz.
- App laedt passende VSCode-Server-Binaerdateien hostseitig herunter und legt sie im zentralen Volume ab.
- Workspace-Container mounten dieses Volume (z. B. nach `/opt/vscode-server`).
- Entrypoint im Container startet den Server aus dem gemounteten Pfad.
- Vorteil: Wiederverwendung ueber mehrere Workspaces, kein Paketmanager im Ziel-Image erforderlich.

## 8. MCP und Security (Phase 3)

- Secret-basierte MCP-Tools laufen nicht direkt im Workspace-Container.
- Ein separater lokaler MCP-Wrapper-Container stellt Spiegel-Funktionalitaet bereit.
- Secrets werden sicher in Windows Credential Manager / DPAPI gespeichert.
- SecretStore ist abstrahiert, um spaetere macOS-/Linux-Implementierungen zu ermoeglichen.
- Workspaces erhalten nur secret-freie MCP-Konfigurationen.

## 9. UI-Struktur (v1)

Design-Referenzen:
- `design/design.html` (Stilrichtung)
- `design/screenshot.png` (visuelle Referenz)

Navigation (Sidebar links):
- Workspaces
- MCP Tools
- Settings

### 9.1 Workspaces-Ansicht

- Scrollbare Liste von Workspaces.
- Pro Eintrag: Name, Beschreibung, Status.
- Aktionen: `Connect`, `Connect Shell`, `Start`, `Stop`, `Delete`.
- CTA fuer `Create Workspace`.

### Tray-Menue (Windows)

- Ein Tray-Menue bietet Schnellaktionen fuer bis zu 10 Workspaces.
- Sortierung: laufende Workspaces zuerst, danach alphabetisch.
- Pro Workspace sind `Connect`, `Connect Shell`, `Start`, `Stop` verfuegbar (statusabhaengig aktiviert/deaktiviert).
- `App beenden` bietet bei laufenden Workspaces den Entscheidungsdialog: `Stoppen + Beenden`, `Ohne Stoppen Beenden`, `Abbrechen`.

### 9.2 MCP Tools-Ansicht

- Auflistung der gespiegelt bereitgestellten MCP-Tools.
- Hinzufuegen/Bearbeiten von Tool-Konfiguration inkl. Secret-Bezug.
- Secret-freie Konfiguration in Clipboard kopierbar.

### 9.3 Settings-Ansicht

- Docker Engine Status + manueller Refresh.
- Default Base Image.
- Default Workspace Path.
- VSCode Path (Auto-Detect + manueller Override).
- Log-Level in v1 fix auf maximal.

## 10. Fehlerbehandlung und Logging

### 10.1 Leitlinien

- Klare und handlungsorientierte UI-Fehlermeldungen.
- Technische Details in Logs.
- Keine Auto-Retry/Recovery in v1.

### 10.2 Fehlerkategorien

- `ValidationError`
- `PolicyError`
- `RuntimeError`
- `IntegrationError`
- `PersistenceError`

### 10.3 Logging-Modell

- Lokal gespeichert, zwei Ebenen:
  - App-Level Logs
  - Workspace-spezifische Logs
- Strukturierte Eintraege mit Zeitstempel, Kategorie, Kontext und Detailtext.
- Retention: 30 Tage.

## 11. Persistenz

- Workspace-Metadaten in lokaler SQLite-Datenbank.
- Persistiert u. a. Identitaet, Konfiguration, Status und Referenzen auf Runtime-Ressourcen.

## 12. Image-Policy

- Erlaubt: Linux-basierte Docker-Images.
- Nicht erlaubt: Windows-Container-Images.
- Beim `Create` wird ein fehlendes Image automatisch nachgeladen; ein manueller Pull ist nicht erforderlich.
- Ungueltige Image-Referenzen (Name/Tag) oder nicht auffindbare Images liefern eine handlungsorientierte Fehlermeldung.
- Inkompatibilitaeten liefern klare UI-Fehlermeldung plus Log-Details.

## 13. Done Criteria pro Phase

Slim Acceptance Model: `Feature + E2E + Non-functional`.

### Phase 1

- Feature: Workspace CRUD/Lifecycle inkl. Safety-Delete und SQLite.
- E2E: Erstellen -> Starten -> Stoppen -> Loeschen vollstaendig in UI.
- Non-functional: Verstaendliche Fehlerbilder bei Docker/Image-Problemen; Logs nachvollziehbar; Type-Checks fehlerfrei.

### Phase 2

- Feature: Zentraler VSCode-Server-Volume-Mechanismus + separater `Connect`.
- E2E: Start -> Connect oeffnet neue VSCode-Instanz und verbindet erfolgreich.
- Non-functional: Connect-Fehler beeinflussen Containerstatus nicht unerwuenscht; Type-Checks fehlerfrei.

### Phase 3

- Feature: MCP-Wrapper-Container + SecretStore-Integration + secret-freie Workspace-Konfiguration.
- E2E: Secret-basiertes MCP-Tool konfigurieren und ueber Wrapper im Workspace nutzen.
- Non-functional: Keine Secret-Leaks in Workspace oder Logs; Type-Checks fehlerfrei.

## 14. Maintainability-Prinzip

Code und Modulgrenzen werden so gestaltet, dass spaetere Erweiterungen (weitere IDEs, weitere Runtimes, weitere Host-Services) ohne grundlegenden Rebuild moeglich sind.  
Ziel in v1 bleibt trotzdem: pragmatische Lieferung ohne vorzeitige Komplexitaet.

