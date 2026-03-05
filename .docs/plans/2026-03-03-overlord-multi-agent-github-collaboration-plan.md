# Implementierungsplan: Overlord-zentrierter GitHub Flow fuer Multi-Agent-System

Stand: 2026-03-03  
Status: ready-for-implementation

## Kurzfassung

Wir bleiben bei GitHub App Install-First und bauen den Flow so aus, dass:
- intern mehrere Subagenten arbeiten,
- extern in GitHub nur der Overlord sichtbar ist,
- der Maintainer (Repo-Owner) mit dem Overlord per Branch/PR kollaboriert,
- keine Subagenten direkt Remote-Push/PR ausfuehren.

Das passt zu den `auto-code`-Specs (Overlord-only remote actor) und wird in `agent-in-a-box` als Infrastruktur bereitgestellt.

## Fest entschiedene Architektur

1. GitHub bleibt die externe Kollaborationsflaeche.
2. Multi-Agent-Isolation bleibt intern (Worktrees, Linux-User, Session-Reports).
3. Externe GitHub-Identitaet ist nur Overlord-App (`<app>[bot]`).
4. Commit-Sichtbarkeit in GitHub ist strikt Overlord-only.
5. V1-Rechteumfang fuer Overlord-App: Minimal Git Flow.
6. Maintainer bleibt menschlicher Entscheider fuer Review/Merge.

## Phase 1: Spec- und Vertragsklarstellung

1. `agent-in-a-box` Spec erweitern:
- `specs/github-cli-repo-access/spec.md` auf Overlord-Collab-Modell erweitern.
- Neue Anforderungen fuer PR-Flow, Overlord-only visibility, Squash-Publish.
- Explizit festhalten: Subagenten duerfen nie direkt Remote schreiben.
2. `auto-code` Alignment:
- Keine Architektur-Aenderung noetig, aber einen Verweis auf das neue GitHub-Infrastrukturverhalten aufnehmen (Overlord-Publish/PR).
3. Akzeptanzkriterien ergaenzen:
- Nur Overlord erscheint in GitHub-Historie/PR-Aktivitaet.
- Maintainer kann PR reviewen und mergen.
- Subagent-Micro-Commits bleiben intern.

## Phase 2: GitHub App Permission-Profil (V1)

1. Verbindliches Permission-Set definieren:
- Repository `Contents: Read & write`
- Repository `Pull requests: Read & write`
- Repository `Metadata: Read` (Basis)
2. Explizit nicht aktiv in V1:
- Admin/Settings
- Actions-Steuerung
- Webhooks als Pflichtpfad
- Org-weite Admin-Rechte
3. Installationsmodus:
- Standard `Only select repositories`.
- Repo-Freigabe bleibt beim Maintainer/Org-Admin.

## Phase 3: Overlord-Publish-Pipeline in `agent-in-a-box`

1. Neue Publish-Policy:
- Vor Remote-Push wird aus internem Arbeitsstand ein Overlord-Squash-Commit erzeugt.
- Subagent-Commits werden nicht direkt nach GitHub gespiegelt.
2. Branch-Strategie:
- Publish-Branch: `overlord/<workspaceId>/<sessionId>`.
- Base-Branch standard: `main` (konfigurierbar).
3. PR-Strategie:
- PR wird aus Publish-Branch gegen Base erstellt.
- PR-Body enthaelt strukturierte Session-Zusammenfassung und Referenz auf interne Reports.
4. Merge-Verhalten:
- Kein Auto-Merge in V1.
- Maintainer merged manuell.

## Phase 4: Oeffentliche Interfaces (entscheidungsfertig)

1. IPC-Erweiterungen (`src/shared/contracts.ts` + Main/Preload):
- `github.overlord.publish.start`
- `github.overlord.publish.status`
- `github.overlord.pr.createOrUpdate`
2. Neue Typen:
- `GitHubOverlordPublishInput`
- `GitHubOverlordPublishResult`
- `GitHubPullRequestSummary`
3. CLI-Erweiterungen (`tools/aib_github_cli/aib_github.py`):
- `aib-github publish --repo owner/repo --base main --session <id> --title <title> --summary-file <path>`
- `aib-github pr --repo owner/repo --base main --head <branch> --title <title> --body-file <path>`
4. Verbindliche Input-Felder:
- `workspaceId`
- `installationId`
- `owner`
- `repo`
- `baseBranch`
- `sessionId`
- `title`
- `summary/reportPath`
5. Verbindliche Output-Felder:
- `publishBranch`
- `commitSha`
- `pullRequestNumber`
- `pullRequestUrl`
- `installationId`

## Phase 5: Sicherheits- und Governance-Regeln

1. Token-Policy:
- Nur kurzlebige Installation Tokens.
- Pro Operation repo-spezifisch und permissions-downscoped.
2. Enforcement:
- Preflight: Binding vorhanden, Installation vorhanden, Repo gehoert zur Installation.
- Push nur bei `accessMode=write`.
3. Redaction:
- Keine Token/Key-Leaks in Logs.
4. Rechtekette:
- App kann nur, was App-Permissions + Installation erlauben.
- Keine impliziten Owner-/Root-Rechte in GitHub.

## Phase 6: Testplan

1. Unit
- Squash-Publish erzeugt Overlord-Autorcommit.
- PR-Payload-Build korrekt.
- Permission/Binding Guards schlagen bei Drift korrekt fehl.
2. Integration
- Publish erzeugt Branch + Commit + PR mit Installation Token.
- Rebind-Fehlerfall bei entfernter Repo-Freigabe.
3. Contract
- Neue IPC-Channels und Typfelder sind stabil.
- CLI-Flags und Fehlertexte konsistent.
4. E2E
- Maintainer installiert App fuer ein eigenes Repo.
- Overlord publiziert Session als PR.
- In GitHub erscheinen nur Overlord-Aktivitaeten.
- Maintainer reviewt/merged erfolgreich.

## Rollout

1. Feature-Flag `AIB_GITHUB_OVERLORD_PUBLISH_V1` fuer gestuften Rollout.
2. Bestehender clone/pull/push-Flow bleibt kompatibel.
3. Dokumentation zuerst, dann UI/CLI-Hinweise, dann Enforcement hard.

## Doku-Deliverables

1. Neuer Guide: `Overlord + Maintainer Collaboration`.
2. Update bestehender Install-First Guide um PR-/Publish-Kapitel.
3. Troubleshooting fuer:
- PR kann nicht erstellt werden
- App-Permissions unvollstaendig
- Repo nicht in Installation
- Strict Overlord commit policy verletzt

## Annahmen und gewaehlte Defaults

1. GitHub bleibt externer Collaboration-Layer.
2. Subagenten sind rein interne Concept Entities.
3. Extern sichtbarer Actor ist nur Overlord.
4. Commit-Sichtbarkeit ist strict Overlord-only via Squash-Publish.
5. Maintainer merged PRs manuell.
6. V1 bleibt bei Minimal Git Flow ohne Admin-/Automation-Breitrechte.
