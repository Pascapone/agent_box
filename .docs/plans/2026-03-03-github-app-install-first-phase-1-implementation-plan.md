# Phase 1 Implementierungsplan: Spec + Contract Klarstellung (Install-First)

Stand: 2026-03-03  
Status: in-progress

## Ziel

Die Spezifikation und IPC-Vertragsflaechen eindeutig auf den Install-First-Flow ausrichten:
- Repo-Freigabe in GitHub App Installation (`Only select repositories`)
- OAuth nur optional fuer Identity, nicht als Repo-Access-Voraussetzung
- Neuer Install-Start-Contract fuer Browser-Installationsflow

## Arbeitspakete

1. Spec auf v1.3.0 anheben
- Datei: `specs/github-cli-repo-access/spec.md`
- `updated` auf `2026-03-03`
- `version` auf `1.3.0`
- R1/R6/ACs auf Install-First umstellen
- OAuth in Anforderungen als optional markieren

2. Shared Contract erweitern
- Datei: `src/shared/contracts.ts`
- Neue Response-Typen fuer Install-Start
- IPC-Channel `github.install.start` hinzufuegen
- `IpcApi.github` um `installStart()` erweitern
- `authMode` fuer Install-First-Status erweitern

3. Contract-Test aktualisieren
- Datei: `test/contract/ipc-contracts.test.js`
- Assertion fuer `github.install.start` ergaenzen

4. Spec-Validierung ausfuehren
- `python .agents/skills/spec-driven-development/scripts/validate_specs.py`
- Fehler beheben, bis gruen

## Erfolgskriterien

- Spec-Validator erfolgreich
- Contract-Datei und Contract-Test enthalten den Install-Start-Kanal
- Spec beschreibt Install-First eindeutig und ohne OAuth-Repo-Zwang
