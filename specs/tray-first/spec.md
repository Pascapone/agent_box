---
id: tray-first
title: Tray-First Window and Workspace Quick Actions
status: active
owner: platform-team
created: 2026-02-28
updated: 2026-02-28
version: 1.3.0
scope: feature
tags:
  - tray
  - windows
  - workspace
  - ux
  - virtual-desktop
  - icon
parents:
  - core-product-spec
children: []
depends_on: []
used_by: []
index: specs/index.md
---

# Tray-First Window and Workspace Quick Actions

## 1. Kontext
Der Nutzer arbeitet mit mehreren Windows Virtual Desktops und braucht schnellen Zugriff auf Workspaces, ohne mehrere App-Instanzen zu starten. Das Hauptfenster darf beim Schliessen den App-Prozess nicht beenden und muss sich aus dem Tray auf dem aktuell aktiven Desktop wieder oeffnen lassen.

## 2. Ziele
- Tray-First als Standard: Fenster schliessen, App bleibt aktiv.
- Wiederherstellung aus dem Tray auf dem aktuell aktiven Desktop.
- Direkte Workspace-Schnellaktionen im Tray ohne Hauptfenster.
- Kontrolliertes Beenden mit klarer Entscheidung fuer laufende Workspaces.
- Konsistente visuelle Qualitaet fuer Tray- und Balloon-Icons.

## 3. Nicht-Ziele
- Kein Multi-Window-UI pro Desktop in dieser Version.
- Keine neuen Workspace-Lifecycle-Regeln ausserhalb des Tray-Flows.
- Keine Persistenz fuer individuelle Tray-Praeferenzen in v1.
- Keine native Windows Virtual Desktop API Integration.

## 4. Glossar
| Begriff | Definition |
|---|---|
| Tray | Windows-Benachrichtigungsbereich rechts unten in der Taskleiste |
| Tray-First | Standardverhalten: Schliessen minimiert in den Tray statt App-Prozess zu beenden |
| Schnellzugriff | Tray-Kontextmenue mit direkten Workspace-Aktionen |
| Balloon | Windows-Infohinweis aus dem Tray (`displayBalloon`) |

## 5. Anforderungen

### R1 - Tray-First bei Fenster-Schliessen
- Klick auf `X` im Hauptfenster darf den App-Prozess nicht beenden.
- Das Hauptfenster wird in den Hintergrund ausgeblendet (`hide`), die App bleibt aktiv.
- Beim ersten Schliessen in einer laufenden Sitzung wird ein einmaliger Hinweis angezeigt, dass die App im Tray weiterlaeuft.

### R2 - Hauptfenster aus Tray wiederherstellen
- Doppelklick auf das Tray-Icon oeffnet und fokussiert das Hauptfenster.
- Der Menuepunkt `Hauptfenster oeffnen` oeffnet und fokussiert das Hauptfenster.
- Ein einfacher Linksklick auf das Tray-Icon fuehrt keine Aktion aus.
- Das Restore aus dem Tray muss auf dem aktuell aktiven Windows-Desktop erscheinen.

### R3 - Single-Instance-Verhalten
- Es darf nur eine App-Instanz laufen.
- Start einer zweiten Instanz bringt die bereits laufende Instanz nach vorne.

### R3.1 - Restore-Strategie fuer Virtual Desktops
- Tray-Restore erzeugt immer ein neues Hauptfenster auf dem aktuellen Desktop-Kontext.
- Ein ggf. vorhandenes Hauptfenster wird vor dem Restore geschlossen.
- Trade-off: nicht persistierte, lokale UI-Zwischenzustaende im Hauptfenster gehen beim Restore verloren.

### R4 - Tray-Schnellzugriff fuer Workspaces
- Das Tray-Menue zeigt bis zu 10 Workspaces.
- Sortierung: laufende Workspaces zuerst, danach alphabetisch nach Name.
- Bei mehr als 10 Workspaces zeigt das Menue `Mehr Workspaces in App anzeigen`.

### R5 - Workspace-Infos im Tray
- Pro Workspace muessen Name und Status (`running`, `stopped`, `error`, `idle`) sichtbar sein.

### R6 - Workspace-Aktionen im Tray
- Verfuegbare Aktionen pro Workspace: `Connect`, `Connect Shell`, `Start`, `Stop`.
- Aktion-Gating:
  - `running`: `Connect`, `Connect Shell`, `Stop` aktiv; `Start` deaktiviert.
  - `stopped`, `idle`, `error`: `Start` aktiv; `Connect`, `Connect Shell`, `Stop` deaktiviert.

### R7 - Statusaktualisierung im Tray
- Tray-Menue wird event-getrieben aktualisiert:
  - nach jeder Tray-Aktion,
  - beim Kontextmenue-Aufruf.
- Kein periodisches Polling.

### R8 - Beenden aus dem Tray
- Menuepunkt `App beenden` beendet die App explizit.
- Wenn keine Workspaces laufen: direkt beenden.
- Wenn laufende Workspaces vorhanden sind: Dialog mit drei Buttons:
  - `Stoppen + Beenden`
  - `Ohne Stoppen Beenden`
  - `Abbrechen`

### R9 - Fehlerfall beim Stoppen vor Beenden
- Falls `Stoppen + Beenden` gewaehlt wurde und mindestens ein `Stop` fehlschlaegt:
  - Beenden wird abgebrochen.
  - Fehlerdialog zeigt betroffene Workspaces.
  - App bleibt aktiv.

### R10 - Icon-Strategie fuer Tray und Balloon
- Tray-Icon muss fuer kleine Darstellung optimiert sein (16x16 resize).
- Balloon-Icon muss aus den verfuegbaren Assets mit maximaler Aufloesung gewaehlt werden.
- Prioritaet der Icon-Quellen:
  - Dateien aus `<resources>/icon` (`.ico` zuerst, dann `.png`)
  - Dateien aus `<app-root>/icon` (`.ico` zuerst, dann `.png`)
  - `<resources>/icon/app.ico`
  - `process.resourcesPath/icon.ico`
  - `<app-root>/build/icon.ico`
  - `<app-root>/design/image.png`
  - Data-URL Fallback nur fuer Tray-Icon
- Das Balloon-Icon wird nur gesetzt, wenn ein gueltiges NativeImage verfuegbar ist.

### R11 - Logging
- Tray-Aktionen und Tray-bezogene Fehler werden im App-Log erfasst.
- Fehlermeldungen fuer Nutzer bleiben handlungsorientiert.

## 6. Akzeptanzkriterien
- AC1: Schliessen des Hauptfensters laesst die App im Tray aktiv.
- AC2: Doppelklick auf Tray stellt das Hauptfenster wieder her.
- AC2.1: Restore aus dem Tray springt nicht in den alten Desktop, sondern zeigt das Fenster im aktuell aktiven Desktop.
- AC3: Tray zeigt maximal 10 Workspaces, laufende zuerst.
- AC4: Tray kann `Connect`, `Connect Shell`, `Start`, `Stop` ausfuehren; ungueltige Aktionen sind deaktiviert.
- AC5: `App beenden` zeigt bei laufenden Workspaces den 3-Button-Dialog.
- AC6: `Stoppen + Beenden` mit Stop-Fehler fuehrt nicht zum App-Ende.
- AC7: Zweiter App-Start oeffnet/fokussiert die bereits laufende Instanz.
- AC8: Balloon-Ersthinweis verwendet ein hochaufloesendes Icon, wenn passende Assets vorhanden sind.
- AC9: Das Schliessen des Fensters erzeugt keinen Main-Process-Fehler im Balloon-Pfad.

## 7. Schnittstellen und Vertraege

### 7.1 Oeffentliche IPC-Vertraege
- Keine neuen Renderer-IPC-Kanaele erforderlich.
- Bestehende Workspace-Use-Cases werden im Main-Prozess fuer Tray-Aktionen wiederverwendet.

### 7.2 Main-Prozess-Vertraege (intern)
- `registerBackendIpc()` liefert zusaetzlich einen Backend-Kontext zur Nutzung durch Tray-Komponenten:
  - `workspaceModule`
  - `loggingModule`
- Neuer `TrayManager`-Vertrag:
  - baut und aktualisiert Tray-Menue,
  - fuehrt Workspace-Aktionen aus,
  - kapselt Quit-Dialoglogik,
  - kapselt Icon-Auswahl fuer Tray und Balloon.

## 8. Datenmodell und Zustaende

### 8.1 App-Window-Zustand
- `visible`: Hauptfenster sichtbar.
- `tray-only`: Hauptfenster verborgen, App aktiv.
- `quitting`: expliziter Beenden-Pfad gestartet.

### 8.2 Zustandsuebergaenge
- `visible` --(X)--> `tray-only`
- `tray-only` --(Tray Doppelklick/oeffnen)--> `visible`
- `visible|tray-only` --(Tray App beenden)--> `quitting`

## 9. Constraints
- Plattform bleibt Windows-only (v1-Rahmen).
- Electron Security-Rahmen bleibt unveraendert (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: false` als dokumentierte Ausnahme).
- Tray-Verhalten muss ohne zusaetzliche Nutzerkonfiguration funktionieren.

## 10. Risiken
- Risiko: Tray-Icon kann in verschiedenen Laufumgebungen fehlen oder unklar angezeigt werden.
  - Mitigation: Fallback-Icon bereitstellen und Tooltip setzen.
- Risiko: Balloon-Icon wirkt unscharf bei niedrig aufgeloesten Assets.
  - Mitigation: groesstes verfuegbares Icon priorisieren.
- Risiko: Workspace-Stop vor Quit kann teilweise fehlschlagen.
  - Mitigation: Quit abbrechen, Fehler klar anzeigen, App aktiv lassen.
- Risiko: Sehr viele Workspaces machen Tray-Menue unuebersichtlich.
  - Mitigation: harte Grenze von 10 und Weiterleitung ins Hauptfenster.

## 11. Offene Punkte
- Keine offenen Punkte fuer v1-Umsetzung.
