# Phase 2 Implementierungsplan: CLI Install-First Flow

Stand: 2026-03-03  
Status: in-progress

## Ziel

`aib-github` soll den GitHub App Installationspfad als Primaer-Flow anbieten:
- `aib-github install` startet/verlinkt die GitHub Installationsseite
- `repos/select/bindings` funktionieren ohne OAuth-Login-Pflicht
- Repo-Listen werden aus GitHub App Installationen abgeleitet

## Arbeitspakete

1. Install-Command einfuehren
- Datei: `tools/aib_github_cli/aib_github.py`
- `cmd_install` ergaenzen
- Install-URL aus App-Slug/Umgebungswert erzeugen
- Browser-Autostart versuchen, immer URL ausgeben

2. Installation-basierte Repo-Discovery standardisieren
- App-JWT-basiert Installationen und Repos laden
- `repos` und `select` auf Install-Repo-Liste umstellen
- OAuth nur noch optional fuer `login/status` bestehen lassen

3. Legacy/Fallback-Pfade haerten
- Kein OAuth-Fallback mehr fuer Git-Ops Token-Issuance
- Bei Legacy-Bindings ohne `installationId`: klarer `rebind_required`-Hinweis

4. CLI Surface erweitern
- Neues Kommando `sync` (Installationen/Repos abrufen und zaehlen)
- Hilfe-/Fehltexte auf Install-First anpassen

## Erfolgskriterien

- `aib-github install` verfuegbar und liefert valide Install-URL
- `aib-github repos` liefert Installation-basierte Repo-Liste ohne OAuth-Pflicht
- `aib-github select` funktioniert auf Basis dieser Liste
- `clone/pull/push` verwenden nur Installation Tokens
