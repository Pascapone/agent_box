Spezifikation: `spec.md`
Frontend-Designdokument: `design\design-system.md`

## Aktueller Prototyp-Stand (2026-02-28)
- Neue Workspaces setzen standardmaessig `HOST=0.0.0.0` und `HOSTNAME=0.0.0.0` (wenn nicht explizit ueberschrieben).
- Workspaces haben zwei Connect-Pfade:
  - `Connect` (VSCode Remote)
  - `Connect Shell` (lokale PowerShell + interaktive Container-Shell via `docker exec`)
- Shell-Connect ist intern strategie-basiert aufgebaut (`ShellLauncherStrategy`), aktuell mit Windows-PowerShell-Implementierung.
