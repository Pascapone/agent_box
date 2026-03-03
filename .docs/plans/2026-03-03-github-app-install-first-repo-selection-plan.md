# Implementierungsplan: GitHub App Install-First Flow (Repo-Auswahl in GitHub UI, kein breit wirkender OAuth-Repo-Scope)

Stand: 2026-03-03
Status: ready-for-implementation
Scope: Naechste Session (Plan-only, keine Code-Aenderungen in diesem Schritt)
Bezug:
- `specs/github-cli-repo-access/spec.md` (muss in naechster Session auf v1.3.0 angehoben werden)
- Research des Users (Option 1 priorisiert)

## 1. Zielbild

Nutzererlebnis und Sicherheit sollen deckungsgleich sein:
- Nutzer startet einen expliziten Installations-Flow fuer die GitHub App.
- Repo-Freigabe geschieht primaer in GitHub selbst: `Only select repositories`.
- Produkt nutzt fuer Git-Operationen ausschliesslich kurzlebige Installation Tokens.
- Kein breit wirkendes OAuth-Repo-Scope als Voraussetzung fuer Repo-Zugriff.

Kernaussage:
- Repo-Berechtigung wird durch GitHub Installation-Scopes erzwungen, nicht nur produktseitig simuliert.

## 2. Problemstellung (aktueller Zwischenstand)

Aktuell besteht ein hybrider Zustand:
- OAuth Device Flow wird weiterhin fuer Login/Discovery genutzt.
- CLI zeigt teils OAuth-Fehlerbilder (z. B. `/login/device/code` 404 bei falscher Client-ID/Flow-Konfiguration).
- Wahrnehmungsproblem: Nutzer sieht moeglicherweise zu breite Authorisierungstexte und verliert Vertrauen.

Risiko:
- Security-Modell ist technisch zwar teilweise downscoped, aber UX und Berechtigungswahrnehmung sind nicht sauber getrennt.

## 3. Architekturentscheidung (Option 1)

## 3.1 Verbindliche Entscheidung

Primaerer Flow fuer Repo-Zugriff:
1. GitHub App Installation (Browser) mit Repo-Auswahl in GitHub UI.
2. Backend authentifiziert sich als App (JWT via Private Key).
3. Backend erzeugt Installation Token fuer konkrete Git-Operationen.
4. Token ist repo- und permission-begrenzt (`contents: read|write`).

Nicht mehr primaer:
- OAuth-App-basierter `repo`-Scope als zentraler Zugriffspfad.

## 3.2 OAuth-Rolle (optional)

OAuth wird optional und klar getrennt:
- Nur falls User-Identitaet fuer UX/Audit benoetigt wird.
- Nicht fuer Repo-Zugriffsrechte.
- Falls aktiviert: minimierter Scope (z. B. `read:user`), kein `repo` als Muss.

## 4. Gewuenschter Nutzer-Flow (Install-First)

1. Nutzer ruft `aib-github install` auf.
2. CLI oeffnet GitHub App Install URL im Browser (oder gibt URL + Hinweis aus).
3. Nutzer waehlt Account/Org und `Only select repositories`.
4. Nach Abschluss kehrt Nutzer zur CLI zurueck.
5. CLI/Backend synchronisiert Installationen + zugaengliche Repos.
6. `aib-github repos` zeigt nur Repos innerhalb der Installation(en).
7. `aib-github select` speichert Bindings inkl. `installationId` + `accessMode`.
8. `clone/pull/push` verwenden nur Installation Tokens.

## 5. Technische Leitplanken

## 5.1 Security

- App Private Key bleibt strikt hostseitig.
- Keine Klartext-Tokens/Private Keys in Logs.
- Standard-Git-Operationen duerfen keinen OAuth User Token mehr verwenden.
- Read/Write Enforcement doppelt:
  - Produktseitig (`push` bei `read` blockieren),
  - GitHub-seitig via token permissions.

## 5.2 API-Nutzung

- App JWT: `RS256`, kurzlebig.
- Installation Token: `POST /app/installations/{id}/access_tokens`.
- Repos pro Installation: ueber Installation-Kontext/API abrufen.
- Optional: vor Ausgabe eines Tokens repo in installation accessible list validieren.

## 6. Plan fuer naechste Session (Implementierungsphasen)

## Phase A - Spec / Contract Klarstellung

1. Spec `github-cli-repo-access` auf v1.3.0 anheben.
2. Anforderungen explizit auf Install-First umstellen.
3. OAuth in Spec als optionalen Identity-Flow markieren.
4. Akzeptanzkriterium ergaenzen:
   - Repo-Zugriff nur nach App-Installation + Repo-Selektion in GitHub UI.

## Phase B - CLI Flow-Redesign

1. Neue Kommandos:
- `aib-github install` (Install URL erzeugen/anzeigen/oeffnen)
- optional `aib-github sync` (Installationen/Repos refresh)

2. Bestehende Kommandos anpassen:
- `login` nicht mehr Pflicht fuer Repo-Zugriff.
- `repos/select/bindings` strikt installation-aware.

3. UX-Text:
- Klar kommunizieren, dass Repo-Freigabe in GitHub erfolgt.
- Keine irrefuehrende Full-Control-Semantik in Produkt-Texten.

## Phase C - Backend Enforcement-Hardening

1. `tokenForRepo` validiert immer:
- Binding vorhanden
- `installationId` gesetzt
- Repo gehoert zur Installation

2. Token-Issuance immer mit:
- `repositories: [repo]`
- `permissions.contents = read|write`

3. Entfernen/Fallback einschraenken:
- OAuth-Token fuer Git-Ops deaktivieren (oder nur temporaer via explicit feature flag fuer Rollback).

## Phase D - Migrations-/Kompatibilitaetspfad

1. Legacy-Bindings ohne `installationId` markieren als `rebind_required`.
2. CLI-Hinweis: `aib-github select --rebind`.
3. Phaseweise Abschaltung alter Pfade.

## Phase E - Doku / Operator Setup

1. Operator-Guide umbauen auf GitHub App Install-First.
2. OAuth nur noch als optionales Kapitel kennzeichnen.
3. Troubleshooting fuer:
- fehlende Installation,
- Org-Approval,
- fehlende Repo-Selection,
- Permissions-Mismatch.

## 7. Datenmodell-Anpassungen (Soll)

Bestehende Richtung weiterverwenden, aber final absichern:
- `workspace_repo_bindings.installation_id` technisch required fuer neue Bindings.
- optional `repository_id` als stabile Referenz.
- `github_installations_cache` als Quelle fuer UI-Listen.

Optional neu:
- `github_installation_repos_cache` fuer schnellere Repo-Validierung ohne Live-API pro Request.

## 8. IPC/Vertragszielbild

Pflichtkanale:
- `github.install.start` (neu, liefert Install URL/Meta)
- `github.installations.list`
- `github.installation.sync`
- `github.repos.list`
- `github.workspaceRepo.bind` (installationId required)
- `github.auth.tokenForRepo` (nur Installation Token)

Optional:
- `github.identity.login.start/poll` (falls OAuth fuer Identity aktiv bleibt)

## 9. Teststrategie

## 9.1 Unit

- App JWT Erstellung
- Installation Token Downscoping
- Guard: kein `installationId` -> harter Fehler
- Guard: Repo nicht in Installation -> harter Fehler

## 9.2 Integration (Stubbed GitHub API)

- Install-URL Flow
- Installation Discovery
- Repo-Listing pro Installation
- Token-Issue read/write

## 9.3 Contract

- Neue/angepasste IPC Kanaele
- Required-Felder (installationId)
- OAuth nicht mehr als Repo-Access-Voraussetzung

## 9.4 Manuell E2E

- Nutzer installiert App mit `Only select repositories`
- Nur ausgewaehlte Repos erscheinen in `repos/select`
- Clone/Pull bei read ok, Push blockiert
- Push bei write erlaubt

## 10. Risiken und Gegenmassnahmen

1. Org-Admins blockieren Installation
- Mitigation: klare CLI-Fehlermeldung + Link zum Approval-Prozess

2. Repo wurde nachtraeglich aus Installation entfernt
- Mitigation: Preflight-Validation vor Token-Issue + rebind/sync Hinweis

3. Komplexitaet im Uebergang (hybrid state)
- Mitigation: Feature-Flag + harte Deaktivierung alter Pfade nach Stabilisierung

## 11. Definition of Done (naechste Session)

- Repo-Zugriff funktioniert ohne OAuth-`repo`-Scope.
- Git-Ops nutzen ausschliesslich Installation Tokens.
- Nutzer waehlt Repo-Freigaben in GitHub UI (`Only select repositories`).
- Legacy-Flow ist klar deprecatet oder hinter Feature-Flag isoliert.
- Specs + Tests sind gruen.

## 12. Konkrete Startreihenfolge naechste Session

1. Spec v1.3.0 schreiben + validieren.
2. CLI Install-Flow (`install`, optional `sync`) umsetzen.
3. Backend Enforcement finalisieren (kein OAuth fallback fuer Git-Ops).
4. Migration/Legacy-Rebind Pfad aktivieren.
5. Contract + Integration + E2E Tests.
6. Operator Guide finalisieren.
