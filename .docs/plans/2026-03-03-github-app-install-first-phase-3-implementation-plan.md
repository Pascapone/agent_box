# Phase 3 Implementierungsplan: Backend Enforcement + Install-Start IPC

Stand: 2026-03-03  
Status: in-progress

## Ziel

Backend-Verhalten vollstaendig auf Install-First absichern:
- Install-URL wird ueber neuen IPC-Vertrag bereitgestellt
- Repo-/Installation-Validierung vor Token-Issuance ist hart
- Repo-Discovery kann ohne OAuth-Pflicht erfolgen

## Arbeitspakete

1. Install-Start im Backend
- Datei: `src/main/backend/services/github.module.ts`
- Methode `installStart()` implementieren
- Install-URL aus `AIB_GITHUB_APP_INSTALL_URL` oder App-Slug ableiten
- App-Slug aus Env oder GitHub `/app` ermitteln

2. IPC-Verkabelung vollstaendig machen
- Dateien:
  - `src/main/backend/ipc/register-ipc.ts`
  - `src/preload/index.ts`
- Channel `github.install.start` registrieren/exponieren

3. OAuth-freie Installation/Repo-Discovery
- `listInstallations`, `syncInstallations`, `listRepos` so erweitern, dass sie ohne OAuth lauffaehig sind (App-Installation-Discovery)
- OAuth weiterhin optional fuer Identity-Status

4. Token-Enforcement haerten
- In `tokenForRepo` zusaetzliche Live-Validierung:
  - Binding vorhanden
  - `installationId` vorhanden
  - Repo weiterhin der Installation zugeordnet
- Danach Token-Issuance mit `repositories` + `permissions.contents` wie bisher

5. Contract-Test anpassen
- Datei: `test/contract/ipc-contracts.test.ts`
- neuen Channel absichern

## Erfolgskriterien

- `github.install.start` liefert Install-URL
- `github.repos.list` funktioniert ohne OAuth-Login bei vorhandenen App-Credentials
- `tokenForRepo` bricht mit klarer Meldung ab, wenn Repo nicht mehr in Installation freigegeben ist
