# Agent in a Box

Schneller Einstieg fuer neue Nutzer: Workspace starten, GitHub verbinden, Session als PR veroeffentlichen.

## 1) Voraussetzungen

- Windows + Docker Desktop + WSL2
- GitHub App installiert mit:
  - `Contents: Read & write`
  - `Pull requests: Read & write`
  - `Metadata: Read`
- Repo in der Installation freigegeben (`Only select repositories`)

## 2) Workspace starten

1. Agent in a Box starten
2. Workspace erstellen
3. Workspace starten
4. `Connect` (VS Code) oder `Connect Shell`

## 3) GitHub verbinden (im Workspace-Terminal)

```bash
aib-github install
aib-github sync
aib-github repos
aib-github select
aib-github bindings
```

Wichtig: Ziel-Repo fuer Publish/PR auf `write` setzen.

## 4) Overlord Publish + PR

```bash
aib-github publish --repo owner/repo --workspace-id <workspaceId> --base <baseBranch> --session <sessionId> --title "<titel>" --summary-file session-summary.md --cwd <repoPath>
aib-github pr --repo owner/repo --base <baseBranch> --head overlord/<workspaceId>/<sessionId> --title "<titel>" --body-file session-summary.md
```

Hinweis: `baseBranch` ist je nach Repo oft `main` oder `master`.

## 5) Wenn etwas klemmt

- `installationsCount: 0`: App/Repo nicht korrekt installiert/freigegeben
- `permissions requested are not granted`: Installation hat neue Rechte noch nicht bestaetigt
- `Publish blocked ... read`: Binding auf `write` umstellen
- `couldn't find remote ref main`: falscher Base-Branch, `master` pruefen

## Weiterfuehrende Guides

- [Quickstart Guide](./.docs/guides/agent-in-a-box-quickstart.md)
- [Overlord + Maintainer Collaboration](./.docs/guides/overlord-maintainer-collaboration.md)
- [GitHub App Install-First Operator Guide](./.docs/guides/github-app-install-first-operator-guide.md)
