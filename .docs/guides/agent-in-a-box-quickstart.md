# Agent in a Box Quickstart

Stand: 2026-03-04

Dieser Guide zeigt dir den schnellsten Weg von `0` auf produktiv:
- Workspace starten
- GitHub App verbinden
- Repo-Rechte setzen
- Overlord Publish + PR ausfuehren

## 1. Voraussetzungen

Du brauchst lokal:
- Windows
- Docker Desktop + WSL2
- Agent in a Box gestartet

Fuer GitHub brauchst du:
- Eine konfigurierte GitHub App (Install-First)
- App-Permissions:
  - `Contents: Read & write`
  - `Pull requests: Read & write`
  - `Metadata: Read`
- Installation mit `Only select repositories` und freigegebenem Ziel-Repo

## 2. In 5 Minuten loslegen

1. In Agent in a Box einen Workspace erstellen.
2. Workspace starten.
3. `Connect` nutzen fuer VS Code Remote.
4. Optional `Connect Shell` fuer direkte Container-Shell.

Ab hier kannst du normal im Workspace entwickeln.

## 3. GitHub App verbinden (im Workspace)

Im Terminal im Workspace:

```bash
aib-github install
aib-github sync
aib-github repos
aib-github select
aib-github bindings
```

Was passiert:
- `install`: oeffnet die App-Installationsseite
- `sync`: holt aktive Installationen + Repo-Freigaben
- `repos`: zeigt verfuegbare Repos
- `select`: setzt Repo-Bindings und Access Mode (`read`/`write`)
- `bindings`: zeigt aktive Bindings

Wichtig:
- Fuer Publish/PR muss das Ziel-Repo als `write` gebunden sein.

## 4. Overlord Publish + PR (Session-Flow)

1. Session-Zusammenfassung schreiben, z. B. `session-summary.md`.
2. Publish-Branch erzeugen:

```bash
aib-github publish --repo owner/repo --workspace-id <workspaceId> --base <baseBranch> --session <sessionId> --title "<titel>" --summary-file session-summary.md --cwd <repoPath>
```

3. PR erstellen/aktualisieren:

```bash
aib-github pr --repo owner/repo --base <baseBranch> --head overlord/<workspaceId>/<sessionId> --title "<titel>" --body-file session-summary.md
```

Beispiel fuer `baseBranch`:
- Viele Repos nutzen `main`
- Manche nutzen `master`

Wenn unsicher:

```bash
git remote show origin
```

Dann `HEAD branch` als `--base` verwenden.

## 5. Typischer Arbeitsalltag

1. Workspace starten
2. Code aendern
3. Session zusammenfassen
4. `publish`
5. `pr`
6. Maintainer reviewt und merged manuell

## 6. Troubleshooting (kurz)

- `installationsCount: 0` bei `aib-github sync`:
  - App ist nicht korrekt installiert oder Repo nicht freigegeben.
- `permissions requested are not granted`:
  - Installation hat neue App-Rechte noch nicht uebernommen.
  - In GitHub Installation oeffnen und neue Permissions bestaetigen.
- `Publish blocked: ... is bound as read`:
  - In `aib-github select` auf `write` setzen.
- `fatal: couldn't find remote ref main`:
  - Falscher Base-Branch, meist `master` statt `main`.

## 7. Referenzen

- Overlord-Kollaboration: `.docs/guides/overlord-maintainer-collaboration.md`
- Operator-Setup: `.docs/guides/github-app-install-first-operator-guide.md`
