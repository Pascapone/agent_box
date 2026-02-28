Spezifikation: `spec.md`
Frontend-Designdokument: `design\design-system.md`

## Spec Driven Development (SDD)

Specs sind die einzige Wahrheitsquelle. Bei Abweichungen zwischen Code und Spec gilt die Spec.

**Workflow:**
1. Spec in `specs/<id>/spec.md` anlegen (Template: `.agents/skills/spec-driven-development/assets/spec-template.md`)
2. Implementieren
3. Validieren: `python .agents/skills/spec-driven-development/scripts/validate_specs.py`

**Struktur:** YAML-Frontmatter (id, title, status, owner, version) + Markdown-Body (Kontext, Ziele, Anforderungen, Akzeptanzkriterien).

## Aktueller Prototyp-Stand (2026-02-28)
- Neue Workspaces setzen standardmaessig `HOST=0.0.0.0` und `HOSTNAME=0.0.0.0` (wenn nicht explizit ueberschrieben).
- Workspaces haben zwei Connect-Pfade:
  - `Connect` (VSCode Remote)
  - `Connect Shell` (lokale PowerShell + interaktive Container-Shell via `docker exec`)
- Shell-Connect ist intern strategie-basiert aufgebaut (`ShellLauncherStrategy`), aktuell mit Windows-PowerShell-Implementierung.
