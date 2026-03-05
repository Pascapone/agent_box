# GitHub App Install-First Operator Guide

Stand: 2026-03-03

Ziel: Repo-Zugriff laeuft ueber GitHub App Installation + Repo-Selektion in GitHub UI (`Only select repositories`). OAuth ist optional und nicht noetig fuer Clone/Pull/Push.

## 1. Deine Verantwortlichkeiten

Du als Betreiber bist verantwortlich fuer:
- GitHub App anlegen, korrekt berechtigen und installieren
- App-ID und Private Key sicher in der Host-Umgebung bereitstellen
- Endnutzern den Install-Flow und Rebind-Prozess bei Aenderungen kommunizieren
- Sicherstellen, dass Private Keys und Tokens nicht in Logs/Support-Tickets landen

## 2. GitHub App in GitHub konfigurieren

1. GitHub -> `Settings` -> `Developer settings` -> `GitHub Apps` -> `New GitHub App`.
2. Setze mindestens:
- `GitHub App name`: z. B. `agent-in-a-box`
- `Homepage URL`: URL deiner Produktseite/Instanz
- `Callback URL`: z. B. `http://localhost/unused`
- `User authorization callback URL`: z. B. `http://localhost/unused`
3. Repository Permissions:
- `Contents`: `Read & write`
- `Pull requests`: `Read & write`
4. Erzeuge unter `Private keys` einen Key und sichere die PEM-Datei.
5. Notiere:
- `App ID`
- `App Slug` (empfohlen fuer stabile Install-URL)

## 3. App installieren und Repo-Auswahl definieren

1. In der App-Seite `Install App`.
2. Ziel-Account/Organisation waehlen.
3. `Only select repositories` waehlen.
4. Nur die Repositories freigeben, die wirklich gebraucht werden.

Wichtig: Diese Repo-Auswahl in GitHub ist die primaere Sicherheitsgrenze.

## 4. Host-Umgebung konfigurieren

In `.env` oder als System-Environment:

```env
AIB_GITHUB_APP_ID=123456
AIB_GITHUB_APP_PRIVATE_KEY_PEM="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
# empfohlen:
AIB_GITHUB_APP_SLUG=your-github-app-slug
# Feature-Flag fuer Overlord Publish/PR:
AIB_GITHUB_OVERLORD_PUBLISH_V1=1
# alternativ explizit:
# AIB_GITHUB_APP_INSTALL_URL=https://github.com/apps/your-github-app-slug/installations/new

# optional nur fuer Identity-Features:
# AIB_GITHUB_OAUTH_CLIENT_ID=Iv1.xxxxx
# AIB_GITHUB_OAUTH_SCOPE=read:user
# AIB_GITHUB_OAUTH_CLIENT_SECRET=xxxxx
```

## 5. Endnutzer-Flow (Workspace/CLI)

Im Workspace:

```bash
aib-github install
aib-github sync
aib-github repos
aib-github select
aib-github bindings
```

Danach Git-Operationen:

```bash
aib-github clone --repo owner/repo --dest <zielordner>
aib-github pull --repo owner/repo --cwd <repo-ordner>
aib-github push --repo owner/repo --cwd <repo-ordner>
```

Hinweise:
- `push` wird bei `read`-Bindings blockiert.
- Tokens werden pro Operation als Installation Token mit `contents: read|write` erzeugt.

Overlord Publish/PR:

```bash
aib-github publish --repo owner/repo --workspace-id <workspaceId> --base main --session <sessionId> --title "<titel>" --summary-file <pfad> --cwd <repo-ordner>
aib-github pr --repo owner/repo --base main --head overlord/<workspaceId>/<sessionId> --title "<titel>" --body-file <pfad>
```

Hinweis:
- Overlord Publish/PR ist nur aktiv, wenn `AIB_GITHUB_OVERLORD_PUBLISH_V1=1` gesetzt ist.
- Merge bleibt in v1 manuell beim Maintainer.

## 6. Legacy-Rebind Verantwortung

Wenn alte Bindings ohne `installationId` existieren:
- Nutzer erhalten einen Rebind-Hinweis.
- Fuehre Rebind ueber `aib-github select --rebind` durch.

Typischer Ausloeser:
- Repo wurde in GitHub aus der App-Installation entfernt oder neu zugeordnet.

## 7. Troubleshooting

- `GitHub App ID is not configured`:
  - `AIB_GITHUB_APP_ID` fehlt.
- `GitHub App private key is not configured`:
  - `AIB_GITHUB_APP_PRIVATE_KEY_PEM` fehlt/ungueltig.
- `GitHub App slug missing`:
  - `AIB_GITHUB_APP_SLUG` oder `AIB_GITHUB_APP_INSTALL_URL` setzen.
- `aib-github install` meldet fehlende Install-URL trotz App-Config:
  - Ursache kann ein `.env`-Bootstrap-Pfadproblem im Host-Prozess sein (nicht zwingend Docker selbst).
  - Reaktion:
    - Sicherstellen, dass die App die richtige `.env` lädt (bei Bedarf `AIB_ENV_FILE=<absoluter-pfad-zur-.env>` setzen).
    - Danach App neu starten und Workspace neu erstellen (Env wird beim Container-Create gesetzt).
- Repo nicht sichtbar in `repos`:
  - App nicht installiert, falscher Account/Org gewaehlt oder Repo nicht in `Only select repositories`.
- Rebind-Meldung bei Git-Operation:
  - `aib-github select --rebind` ausfuehren und Binding neu setzen.
- PR kann nicht erstellt werden:
  - App-Permission `Pull requests: Read & write` pruefen.
  - Sicherstellen, dass das Repo in der Installation freigegeben ist.
