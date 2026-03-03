---
id: github-cli-repo-access
title: GitHub CLI Repo Access (GitHub App + OAuth, Fine-Grained)
status: draft
owner: platform-team
created: 2026-03-01
updated: 2026-03-02
version: 1.2.0
scope: feature
tags:
  - github
  - cli
  - workspace
  - auth
  - textual
parents:
  - core-product-spec
children: []
depends_on:
  - core-product-spec
used_by: []
index: specs/index.md
---

# GitHub CLI Repo Access (GitHub App + OAuth, Fine-Grained)

## 1. Kontext

Bei jedem neuen Workspace wird ein neuer Container erstellt. Fuer private GitHub-Repositories waere ein manueller Key-Import pro Workspace unpraktisch und fehleranfaellig. Das Produkt braucht deshalb einen zentralen, wiederverwendbaren Connect-Flow fuer GitHub und eine einfache Repo-Freigabe pro Workspace.

Der Zugriff erfolgt ueber eine GitHub App mit OAuth Device Flow fuer den User-Login. Der Nutzer gibt keine App-ID oder Private-Key Daten ein. Fine-grained Enforcement erfolgt ueber kurzlebige Installation Tokens, die pro Git-Operation auf genau ein Repo und `contents: read|write` eingeschraenkt werden.

## 2. Ziele

- Nutzer kann GitHub ohne manuelle PAT-/SSH-Key-Eingabe verbinden.
- Nutzer kann in einer CLI mehrere Repositories auswaehlen (Multi-Select).
- Nutzer kann pro ausgewaehltem Repo den Zugriff `read` oder `write` setzen.
- Workspaces koennen die ausgewaehlten Repos mit den gesetzten Rechten klonen/pullen/pushen.
- Die CLI wird zusammen mit Workspace-Umgebung bereitgestellt.

## 3. Nicht-Ziele

- Kein GitHub Actions Triggering.
- Keine Webhook-Verarbeitung fuer Auto-Pull.
- Kein Support fuer andere Git-Provider in v1.
- Kein GHES-Support in v1 (nur GitHub.com).
- Keine Web-UI fuer diesen Flow in v1.

## 4. Glossar

| Begriff | Definition |
|---------|------------|
| OAuth Device Flow | CLI-freundlicher OAuth-Flow mit User-Code und Browser-Bestaetigung |
| GitHub App | GitHub App mit Installation(en), App ID und Private Key (nur Host-Backend) |
| Access Mode | Zugriffsstufe fuer ein Workspace-Repo-Binding: `read` oder `write` |
| Workspace Repo Binding | Persistierte Verknuepfung zwischen Workspace und freigegebenem GitHub-Repo inkl. Access Mode |
| Textual CLI | Terminal-UI auf Python-Basis fuer interaktive Auswahl- und Connect-Flows |

## 5. Anforderungen

### R1 - GitHub Connect per GitHub App OAuth Device Flow

- Das System muss per GitHub App User Authorization (Device Flow) verbinden.
- Nutzer duerfen keine App-ID/Private-Key/Installation-ID manuell eingeben muessen.
- Der Connect-Flow muss in einer CLI ohne lokalen Browser-Zwang nutzbar sein (User-Code + Verifikations-URL reichen).
- Der Flow muss fuer selbst gehostete Nutzung geeignet sein.

### R2 - CLI-first Bedienung mit Textual

- Der komplette Connect- und Repo-Selection-Flow muss ueber eine minimale CLI bedienbar sein.
- Die CLI muss Multi-Select fuer Repositories unterstuetzen.
- Die CLI muss pro ausgewaehltem Repo den Access Mode `read` oder `write` setzen lassen.

### R3 - Repo-Bindings pro Workspace

- Das System muss ausgewaehlte Repositories pro Workspace persistieren.
- Pro Binding muessen mindestens `owner`, `repo` und `accessMode` gespeichert werden.
- Der Access Mode muss pro Binding unabhaengig sein.

### R4 - Fine-grained Rechteabbildung und Git-Operationen

- `read` muss Clone/Pull erlauben und Push unterbinden.
- `write` muss Clone/Pull/Push erlauben.
- Git-Operationen muessen ueber GitHub App Installation Tokens erfolgen.
- Installation Tokens muessen pro Operation auf genau das gebundene Repo eingeschraenkt werden.
- `read` muss technisch ueber `permissions.contents = read` erzwungen werden.
- `write` muss technisch ueber `permissions.contents = write` erzwungen werden.
- OAuth-Tokens duerfen nicht als Klartext in Logs erscheinen.
- Persistierte OAuth-Secrets duerfen nicht im Klartext gespeichert werden.

### R5 - Workspace/Container-Verfuegbarkeit

- Die CLI muss fuer den Workspace-Flow verfuegbar sein, sodass Repos im Kontext des Workspaces genutzt werden koennen.
- Der Workspace-Erstellungs-/Startpfad muss die noetigen Voraussetzungen fuer die CLI bereitstellen.
- Der bestehende Base-Image-Ansatz bleibt erhalten; der Flow darf die freie Base-Image-Wahl nicht aufheben.

### R6 - Scope- und Plattformgrenzen

- v1 unterstuetzt nur GitHub.com.
- v1 unterstuetzt nur die beiden Access Modes `read` und `write`.
- v1 enthaelt keine Actions-/Webhook-Automatisierung.
- v1 nutzt OAuth nur fuer User-Login/Installation Discovery; Git-Ops nutzen Installation Tokens.

### R7 - Sicherheit und Logging

- Secrets und Tokens duerfen nicht im Klartext in Logs erscheinen.
- Persistierte Secrets muessen verschluesselt abgelegt werden.
- Fehlermeldungen fuer Nutzer muessen handlungsorientiert sein; technische Details gehen in technische Logs.

## 6. Akzeptanzkriterien

- AC1: Ein Nutzer kann GitHub verbinden, ohne PAT oder SSH-Key manuell einzugeben.
- AC2: Die CLI zeigt verfuegbare Repositories an und ermoeglicht Multi-Select.
- AC3: Fuer jedes ausgewaehlte Repo kann `read` oder `write` gesetzt und persistiert werden.
- AC4: Ein Repo mit `read` kann im Workspace geklont und gepullt werden; Push wird blockiert; das ausgehende Token hat `contents: read`.
- AC5: Ein Repo mit `write` kann im Workspace geklont, gepullt und gepusht werden; das ausgehende Token hat `contents: write`.
- AC6: Die CLI ist im Workspace-Flow verfuegbar und nutzbar.
- AC7: In Logs erscheinen keine Klartext-Tokens oder Secrets.

## 7. Schnittstellen und Vertraege

Geplante Vertragsflaechen fuer diesen Scope:

- CLI-Kommandogruppe `aib github` (Login, Repo-Liste, Auswahl, Binding-Verwaltung).
- IPC/Backend-Vertraege fuer:
  - Starten und Abschliessen des Device-Flows
  - Auflisten von App-Installationen fuer den eingeloggten User
  - Auflisten von Repositories
  - Speichern/Lesen/Loeschen von Workspace-Repo-Bindings
  - Ausgabe von Installation-Token-basierten Auth-Daten fuer Git-Operationen

Hinweis: Exakte Namen der Kommandos/Kanaele werden in der Implementierung finalisiert, muessen aber den MVP-Scope (`connect`, Multi-Select, `read`/`write`) vollstaendig abdecken.

## 8. Datenmodell und Zustaende

Minimal erforderliche Entitaeten:

- `GitHubOAuthConnection`
  - OAuth-Token, User-Metadaten (Login, User-ID), Scope-Metadaten
- `GitHubInstallationCache`
  - `installationId`
  - `accountLogin`
  - `repositorySelection`
  - `permissionsJson`
  - `syncedAt`
- `WorkspaceRepoBinding`
  - `workspaceId`
  - `installationId`
  - `owner`
  - `repo`
  - `accessMode` (`read` | `write`)

Zustaende (fachlich):

- GitHub-Verbindung: `disconnected` -> `connected`
- Repo-Binding: `unbound` -> `bound(read|write)` -> `unbound`

## 9. Constraints

- Windows-only Rahmen aus Core-Spec bleibt gueltig.
- Workspace-Basis bleibt Docker Desktop + WSL2.
- Keine Aufweichung der Sicherheitsanforderungen durch Convenience-Features.
- V1 bleibt bewusst klein: kein Provider-Abstraktionslayer fuer mehrere Git-Provider.

## 10. Risiken

- Risiko: Installation-Token-Erstellung scheitert bei App- oder Repo-Permissions.
  - Mitigation: Validierung vor Token-Issue und handlungsorientierte Fehlermeldung mit Repo/Installation.
- Risiko: Base-Images ohne Python/pip erschweren CLI-Bereitstellung.
  - Mitigation: Definierter Provisioning-Schritt fuer erforderliche CLI-Runtime im Workspace-Flow.
- Risiko: Token/Secret-Leaks ueber Logs oder Fehlermeldungen.
  - Mitigation: Zentrale Redaction-Regeln und keine Ausgabe sensitiver Payloads.

## 11. Offene Punkte

- Ob ein expliziter manueller Sync-Trigger fuer Installations-Cache dauerhaft gebraucht wird.
