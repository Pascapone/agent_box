# GitHub App + OAuth Setup (Operator)

Ziel: Endnutzer fuehren nur `aib-github login` aus. Repo-Zugriff wird ueber kurzlebige GitHub App Installation Tokens (repo- und permission-downscoped) erteilt.

## 1. GitHub App einmalig anlegen

1. GitHub -> `Settings` -> `Developer settings` -> `GitHub Apps` -> `New GitHub App`.
2. Setze mindestens:
   - `GitHub App name`: z. B. `agent-in-a-box`
   - `Homepage URL`: Projekt-/Instanz-URL
   - `Callback URL`: z. B. `http://localhost/unused`
   - `User authorization callback URL`: z. B. `http://localhost/unused`
   - `Expire user authorization tokens`: empfohlen aktiv
3. Repository permissions:
   - `Contents`: `Read & write`
4. Speichern und danach notieren:
   - `App ID`
   - `Client ID`
5. Unter `Private keys` einen Key erzeugen und das PEM sichern.

## 2. App installieren

1. In der GitHub App auf `Install App`.
2. Fuer User/Org installieren.
3. Empfohlen: `Only select repositories` fuer minimale Rechte.

## 3. Host-Umgebung konfigurieren

In `.env` (oder als System-Environment beim App-Start):

```env
AIB_GITHUB_APP_ID=123456
AIB_GITHUB_APP_PRIVATE_KEY_PEM="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
AIB_GITHUB_OAUTH_CLIENT_ID=Iv1.xxxxx
AIB_GITHUB_OAUTH_SCOPE=read:user
# optional
# AIB_GITHUB_OAUTH_CLIENT_SECRET=xxxxx
```

Wichtig:
- `AIB_GITHUB_APP_PRIVATE_KEY_PEM` bleibt im Host-Backend.
- Keine Ausgabe dieser Werte in Logs/Screenshots.

## 4. Nutzer-Flow im Workspace

1. Workspace neu starten (damit aktuelle CLI bereitsteht).
2. In der Workspace-Shell:

```bash
aib-github login
aib-github repos
aib-github select
aib-github bindings
```

Hinweis: `repos/select` sind installation-aware und zeigen `installationId` je Repo.

## 5. Fehlerbilder

- `GitHub App ID is not configured`:
  - `AIB_GITHUB_APP_ID` fehlt.
- `GitHub App private key is not configured`:
  - `AIB_GITHUB_APP_PRIVATE_KEY_PEM` fehlt/leer.
- Keine Repos sichtbar:
  - App nicht installiert oder falscher Installation-Umfang (`Selected repositories`).
