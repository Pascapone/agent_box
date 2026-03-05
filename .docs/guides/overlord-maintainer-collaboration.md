# Overlord + Maintainer Collaboration Guide

Stand: 2026-03-04

Ziel: Intern koennen mehrere Subagenten arbeiten. Extern in GitHub sieht man nur Overlord-Publish-Branches und Overlord-PRs fuer den Maintainer-Review.

## 1. Was du einrichten musst

1. GitHub App Permissions:
- `Contents: Read & write`
- `Pull requests: Read & write`
- `Metadata: Read` (Basis)
2. Installation:
- App auf den Ziel-Account/die Ziel-Org installieren.
- `Only select repositories` und nur benoetigte Repos freigeben.
3. Host-Environment:

```env
AIB_GITHUB_APP_ID=...
AIB_GITHUB_APP_PRIVATE_KEY_PEM="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
AIB_GITHUB_APP_SLUG=...
AIB_GITHUB_OVERLORD_PUBLISH_V1=1
```

## 2. Workspace-Setup

Im Workspace:

```bash
aib-github install
aib-github sync
aib-github select
aib-github bindings
```

Wichtig: Das Ziel-Repo muss als `write` gebunden sein, sonst werden Publish/PR blockiert.

## 3. Overlord Flow (pro Session)

1. Session Summary/Report-Datei erzeugen (z. B. `session-summary.md`).
2. Publish:

```bash
aib-github publish --repo owner/repo --workspace-id <workspaceId> --base main --session <sessionId> --title "<titel>" --summary-file session-summary.md --cwd <repoPath>
```

3. PR erstellen/aktualisieren:

```bash
aib-github pr --repo owner/repo --base main --head overlord/<workspaceId>/<sessionId> --title "<titel>" --body-file session-summary.md
```

## 4. Maintainer Flow

1. PR in GitHub pruefen.
2. Review-Kommentare geben oder Approve.
3. Manuell mergen (kein Auto-Merge in v1).

## 5. Typische Fehler

- `Overlord publish flow is disabled`:
  - `AIB_GITHUB_OVERLORD_PUBLISH_V1=1` setzen.
- `Publish blocked: ... is bound as read`:
  - Binding auf `write` umstellen.
- PR 403/404/422:
  - App-Permissions und Repo-Installation pruefen.
  - Sicherstellen, dass `head` Branch existiert (erst `publish`, dann `pr`).
