---
id: github-cli-repo-access
title: GitHub CLI Repo Access (Install-First, Fine-Grained, Overlord Collaboration)
status: draft
owner: platform-team
created: 2026-03-01
updated: 2026-03-04
version: 1.4.0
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

# GitHub CLI Repo Access (GitHub App Install-First, Fine-Grained)

## 1. Kontext

Bei jedem neuen Workspace wird ein neuer Container erstellt. Fuer private GitHub-Repositories waere ein manueller Key-Import pro Workspace unpraktisch und fehleranfaellig. Das Produkt braucht deshalb einen zentralen, wiederverwendbaren Connect-Flow fuer GitHub und eine einfache Repo-Freigabe pro Workspace.

Der Zugriff erfolgt primaer ueber GitHub App Installation im Browser. Die Repo-Freigabe wird in GitHub selbst ueber `Only select repositories` gesteuert. Fine-grained Enforcement erfolgt ueber kurzlebige Installation Tokens, die pro Git-Operation auf genau ein Repo und `contents: read|write` eingeschraenkt werden.

## 2. Ziele

- Nutzer kann GitHub ohne manuelle PAT-/SSH-Key-Eingabe verbinden.
- Nutzer kann in einer CLI mehrere Repositories auswaehlen (Multi-Select).
- Nutzer kann pro ausgewaehltem Repo den Zugriff `read` oder `write` setzen.
- Workspaces koennen die ausgewaehlten Repos mit den gesetzten Rechten klonen/pullen/pushen.
- Die CLI wird zusammen mit Workspace-Umgebung bereitgestellt.
- Overlord kann einen session-basierten Publish-Branch erstellen und einen PR fuer Maintainer erzeugen/aktualisieren.
- Externe GitHub-Aktivitaet bleibt Overlord-zentriert; Subagenten bleiben intern.

## 3. Nicht-Ziele

- Kein GitHub Actions Triggering.
- Keine Webhook-Verarbeitung fuer Auto-Pull.
- Kein Support fuer andere Git-Provider in v1.
- Kein GHES-Support in v1 (nur GitHub.com).
- Keine Web-UI fuer diesen Flow in v1.
- Kein Auto-Merge in v1 (Maintainer merged manuell).

## 4. Glossar

| Begriff | Definition |
|---------|------------|
| Install-First Flow | Nutzer startet App-Installation, waehlt Account/Org und Repo-Selektion in GitHub UI |
| OAuth Device Flow | Optionaler CLI-freundlicher OAuth-Flow mit User-Code und Browser-Bestaetigung (nur Identity) |
| GitHub App | GitHub App mit Installation(en), App ID und Private Key (nur Host-Backend) |
| Access Mode | Zugriffsstufe fuer ein Workspace-Repo-Binding: `read` oder `write` |
| Workspace Repo Binding | Persistierte Verknuepfung zwischen Workspace und freigegebenem GitHub-Repo inkl. Access Mode |
| Textual CLI | Terminal-UI auf Python-Basis fuer interaktive Auswahl- und Connect-Flows |
| Overlord Publish Branch | Session-basierter Publish-Branch nach Schema `overlord/<workspaceId>/<sessionId>` |
| Overlord Squash Publish | Veroeffentlichung als einzelner Overlord-Commit statt Spiegelung interner Micro-Commits |

## 5. Anforderungen

### R1 - GitHub Connect per App Installation (Install-First)

- Das System muss einen Installations-Start fuer die GitHub App bereitstellen (`install`), der eine Browser-URL fuer den GitHub App Installationsdialog liefert.
- Nutzer duerfen keine App-ID/Private-Key/Installation-ID manuell eingeben muessen.
- Die Repo-Freigabe muss primaer im GitHub Installationsdialog erfolgen (`Only select repositories`).
- Der Flow muss fuer selbst gehostete Nutzung geeignet sein.

### R2 - CLI-first Bedienung mit Textual

- Der komplette Connect- und Repo-Selection-Flow muss ueber eine minimale CLI bedienbar sein.
- Die CLI muss Multi-Select fuer Repositories unterstuetzen.
- Die CLI muss pro ausgewaehltem Repo den Access Mode `read` oder `write` setzen lassen.
- Die CLI muss einen expliziten Installationspfad bereitstellen (`aib-github install`), inklusive Link-Ausgabe fuer Umgebungen ohne Browser-Autostart.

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
- Vor Token-Issue muss validiert werden, dass das gebundene Repo weiterhin Teil der Installation ist.

### R5 - Workspace/Container-Verfuegbarkeit

- Die CLI muss fuer den Workspace-Flow verfuegbar sein, sodass Repos im Kontext des Workspaces genutzt werden koennen.
- Der Workspace-Erstellungs-/Startpfad muss die noetigen Voraussetzungen fuer die CLI bereitstellen.
- Der bestehende Base-Image-Ansatz bleibt erhalten; der Flow darf die freie Base-Image-Wahl nicht aufheben.

### R6 - Scope- und Plattformgrenzen

- v1 unterstuetzt nur GitHub.com.
- v1 unterstuetzt nur die beiden Access Modes `read` und `write`.
- v1 enthaelt keine Actions-/Webhook-Automatisierung.
- v1 nutzt fuer Git-Ops ausschliesslich Installation Tokens.
- OAuth ist optional und darf nur fuer Identity/Profilzwecke verwendet werden; OAuth ist keine Voraussetzung fuer Repo-Zugriff.

### R7 - Sicherheit und Logging

- Secrets und Tokens duerfen nicht im Klartext in Logs erscheinen.
- Persistierte Secrets muessen verschluesselt abgelegt werden.
- Fehlermeldungen fuer Nutzer muessen handlungsorientiert sein; technische Details gehen in technische Logs.
- App-Private-Key darf nur im Host-Backend genutzt werden.

### R8 - Overlord-only Publish und PR-Flow

- Das System muss einen Overlord-Publish-Flow bereitstellen (`publish`), der einen session-basierten Branch `overlord/<workspaceId>/<sessionId>` erzeugt oder aktualisiert.
- Vor Remote-Publish muss der externe Commit als Overlord-Squash-Commit erzeugt werden.
- Subagent-Micro-Commits duerfen nicht direkt in GitHub publiziert werden.
- Das System muss einen PR-Flow bereitstellen (`pr`), der einen Pull Request gegen `baseBranch` erstellt oder aktualisiert.
- PR-Flow muss fuer Maintainer-Review + manuellen Merge ausgelegt sein.

### R9 - Overlord Governance und Preflight-Enforcement

- Overlord Publish/PR muss per Feature-Flag `AIB_GITHUB_OVERLORD_PUBLISH_V1` steuerbar sein.
- Publish/PR darf nur auf `write`-Bindings erfolgen.
- Publish/PR muss validieren, dass `installationId`, Binding und Installations-Repo-Zugehoerigkeit konsistent sind.
- Kurzlebige Installation Tokens muessen pro Operation ausgestellt werden; Token/Keys duerfen nicht in Logs erscheinen.

## 6. Akzeptanzkriterien

- AC1: Ein Nutzer kann den Install-First-Flow starten und in GitHub App-Installation + Repo-Selektion (`Only select repositories`) durchfuehren, ohne PAT oder SSH-Key manuell einzugeben.
- AC2: Die CLI zeigt verfuegbare Repositories an und ermoeglicht Multi-Select.
- AC3: Fuer jedes ausgewaehlte Repo kann `read` oder `write` gesetzt und persistiert werden.
- AC4: Ein Repo mit `read` kann im Workspace geklont und gepullt werden; Push wird blockiert; das ausgehende Token hat `contents: read`.
- AC5: Ein Repo mit `write` kann im Workspace geklont, gepullt und gepusht werden; das ausgehende Token hat `contents: write`.
- AC6: Die CLI ist im Workspace-Flow verfuegbar und nutzbar.
- AC7: In Logs erscheinen keine Klartext-Tokens oder Secrets.
- AC8: Git-Ops funktionieren ohne OAuth-`repo`-Scope; OAuth ist nicht notwendig, um Repos zu klonen/pullen/pushen.
- AC9: Overlord Publish erzeugt einen Publish-Branch im Format `overlord/<workspaceId>/<sessionId>` und liefert `publishBranch` + `commitSha`.
- AC10: PR-Flow erstellt oder aktualisiert einen Pull Request gegen `baseBranch` und liefert `pullRequestNumber` + `pullRequestUrl`.
- AC11: Overlord-Publish/PR wird bei `read`-Bindings oder Installation-Drift blockiert und gibt handlungsorientierte Fehler aus.
- AC12: Bei aktivem Overlord-Flow sind externe GitHub-Aktivitaeten auf Overlord-Publish/PR ausgerichtet; Maintainer merged manuell.

## 7. Schnittstellen und Vertraege

Geplante Vertragsflaechen fuer diesen Scope:

- CLI-Kommandogruppe `aib github` (Login, Repo-Liste, Auswahl, Binding-Verwaltung).
- Overlord-CLI:
  - `aib-github publish --repo owner/repo --workspace-id <id> --base <branch> --session <id> --title <title> --summary-file <path>`
  - `aib-github pr --repo owner/repo --base <branch> --head <branch> --title <title> --body-file <path>`
- IPC/Backend-Vertraege fuer:
  - Starten des GitHub App Installations-Flows (Install-URL)
  - Optional: Starten und Abschliessen des Device-Flows fuer Identity
  - Auflisten von App-Installationen fuer den eingeloggten User
  - Auflisten von Repositories
  - Speichern/Lesen/Loeschen von Workspace-Repo-Bindings
  - Ausgabe von Installation-Token-basierten Auth-Daten fuer Git-Operationen
  - Overlord Publish/PR:
    - `github.overlord.publish.start`
    - `github.overlord.publish.status`
    - `github.overlord.pr.createOrUpdate`

Hinweis: Exakte Namen der Kommandos/Kanaele werden in der Implementierung finalisiert, muessen aber den MVP-Scope (`connect`, Multi-Select, `read`/`write`) vollstaendig abdecken.

## 8. Datenmodell und Zustaende

Minimal erforderliche Entitaeten:

- `GitHubOAuthConnection`
  - optional OAuth-Token, User-Metadaten (Login, User-ID), Scope-Metadaten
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
