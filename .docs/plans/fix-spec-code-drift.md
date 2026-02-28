# Plan: Spec-Code-Drift beheben

Erstellt: 2026-02-28
Status: Draft

## Uebersicht

Dieser Plan adressiert alle identifizierten Drifts zwischen Spec und Code aus dem Drift-Report vom 2026-02-28.

---

## 1. KRITISCH: SecretStore-Implementierung

**Problem:** Spec fordert Windows Credential Manager / DPAPI, Code nutzt In-Memory `Map<string, string>`. Secrets gehen bei App-Neustart verloren.

### 1.1 Ziel

Secrets persistent und sicher in Windows Credential Manager speichern.

### 1.2 Schritte

1. **Dependency hinzufuegen**
   - `npm install keytar` (Node.js Native Addon fuer System-Keychain)
   - Alternativ: Windows DPAPI via `node:crypto` (keine Dependency)

2. **SecretStore-Interface definieren** (falls nicht vorhanden)
   ```typescript
   // src/main/backend/adapters/secret-store.ts
   export interface SecretStoreAdapter {
     set(key: string, value: string): Promise<string>
     get(key: string): Promise<string | null>
     delete(key: string): Promise<boolean>
     exists(key: string): Promise<boolean>
   }
   ```

3. **WindowsCredentialStore-Adapter implementieren**
   - Nutzt `keytar` oder DPAPI
   - Service-Name: `AgentInABox`
   - Key-Prefix: `mcp:` fuer MCP-Secrets

4. **SecretStore-Klasse refactoren**
   - In-Memory-Cache als Fallback/Layer
   - Persistenz in Windows Credential Manager

5. **Tests schreiben**
   - Unit-Tests mit Mock
   - Integration-Test: Secret setzen, App neu starten, Secret lesen

6. **Dokumentation**
   - Security-Hinweis in README/Spec

### 1.3 Akzeptanzkriterien

- [ ] Secrets ueberleben App-Neustart
- [ ] Secrets sind nicht im Dateisystem lesbar
- [ ] Fallback auf In-Memory wenn Credential Manager nicht verfuegbar

### 1.4 Aufwand

**Schaetzung:** 4-6 Stunden

---

## 2. KRITISCH: VSCode Server Volume-Mechanismus

**Problem:** Spec Phase 2 fordert zentralen VSCode-Server in persistentem Volume. Code nutzt `attached-container+` ohne zentralen Server.

### 2.1 Entscheidung noetig

- **Option A:** Spec anpassen - `attached-container+` ist bereits funktional und einfacher
- **Option B:** Code anpassen - Zentralen VSCode Server Volume implementieren

### 2.2 Empfehlung: Option A (Spec anpassen)

**Begruendung:**
- `attached-container+` funktioniert mit Docker Desktop WSL2
- Zentraler Server-Mechanismus ist komplex (Versionierung, Updates, Kompatibilitaet)
- Aktueller Ansatz ist wartungsarm

### 2.3 Schritte (Option A)

1. **Spec aktualisieren**
   - `specs/core-product-spec/spec.md` Abschnitt "VSCode Server (Phase 2)" entfernen/vereinfachen
   - Neuer Ansatz: VSCode Remote mit `attached-container+` als v1-Implementierung

2. **Index aktualisieren**
   - Phase 2 als "abgeschlossen" markieren oder neu definieren

### 2.4 Akzeptanzkriterien

- [ ] Spec beschreibt aktuellen Connect-Mechanismus korrekt
- [ ] Keine Diskrepanz zwischen Spec und Code

### 2.5 Aufwand

**Schaetzung:** 1-2 Stunden

---

## 3. MITTEL: Workspace-Status `idle`

**Problem:** Code hat zusaetzlichen Status `idle`, Spec definiert nur `stopped`, `running`, `error`.

### 3.1 Entscheidung noetig

- **Option A:** Spec erweitern - `idle` als gueltigen Status aufnehmen
- **Option B:** Code aendern - `idle` entfernen oder in `stopped` umbenennen

### 3.2 Empfehlung: Option A (Spec erweitern)

**Begruendung:**
- `idle` kann einen initial/gestoppt-Status ohne Fehler darstellen
- Code-Aenderung wuerde bestehende Datenbank-Eintraege betreffen

### 3.3 Schritte

1. **Spec aktualisieren**
   - `specs/core-product-spec/spec.md` Abschnitt "R7 - Statusmodell"
   - Zustaende: `stopped`, `running`, `error`, `idle`

2. **Glossar erweitern**
   - Definition fuer `idle`: "Workspace erstellt aber nie gestartet, oder nach Clean-Stop"

3. **Code-Verhalten dokumentieren**
   - Wann wird `idle` vs `stopped` gesetzt?

### 3.4 Akzeptanzkriterien

- [ ] Spec listet alle 4 Status
- [ ] Jeder Status hat Definition im Glossar

### 3.5 Aufwand

**Schaetzung:** 30 Minuten

---

## 4. MITTEL: MCP Phase 3 vorgezogen

**Problem:** Spec definiert MCP als Phase 3 (spaeter), Code ist bereits voll implementiert.

### 4.1 Empfehlung: Spec aktualisieren

Phase 3 wurde vorgezogen und ist bereits implementiert.

### 4.2 Schritte

1. **Spec aktualisieren**
   - `specs/core-product-spec/spec.md` Phasen-Definition
   - Phase 3 Status: "abgeschlossen" oder in Phase 1 integrieren

2. **Done Criteria pruefen**
   - Phase 3 Akzeptanzkriterien gegen Code verifizieren
   - Offene Punkte klaren (SecretStore siehe Punkt 1)

### 4.3 Akzeptanzkriterien

- [ ] Spec spiegelt aktuellen Implementierungsstand
- [ ] Phase 3 nicht mehr als "spaeter" markiert

### 4.4 Aufwand

**Schaetzung:** 30 Minuten

---

## 5. GERING: Log-Level UI-Setting

**Problem:** Spec sagt "Log-Level in v1 fix auf maximal", Code hat kein UI-Setting.

### 5.1 Bewertung

Keine Drift - Spec und Code sind konform. Log-Level ist fix (maximal), kein UI-Setting noetig.

### 5.2 Aktion

Keine Aktion noetig. Optional: Spec klaeren ("fix auf maximal" = kein UI-Setting).

### 5.3 Aufwand

**Schaetzung:** 0 Minuten (keine Aktion)

---

## 6. Alte spec.md entfernen

### 6.1 Schritte

1. **Nach Migration pruefen**
   - `spec.md` im Stammverzeichnis kann geloescht werden
   - Inhalt ist vollstaendig in `specs/core-product-spec/spec.md`

2. **Loeschen**
   - `rm spec.md`
   - Optional: Git-History behaelt die Datei

### 6.2 Aufwand

**Schaetzung:** 5 Minuten

---

## Zusammenfassung

| Prioritaet | Aufgabe | Aufwand | Status |
|------------|---------|---------|--------|
| KRITISCH | SecretStore mit Windows Credential Manager | 4-6h | Todo |
| KRITISCH | VSCode Server Spec anpassen | 1-2h | Todo |
| MITTEL | Status `idle` in Spec aufnehmen | 30min | Todo |
| MITTEL | MCP Phase 3 Status aktualisieren | 30min | Todo |
| GERING | Log-Level (keine Aktion) | 0min | Done |
| CLEANUP | Alte spec.md loeschen | 5min | Todo |

**Gesamtaufwand:** ~7-9 Stunden

---

## Reihenfolge

1. Spec-Updates zuerst (Punkte 2, 3, 4) - schnell, klaert Anforderungen
2. SecretStore-Implementierung (Punkt 1) - kritisch fuer Production
3. Cleanup (Punkt 6)

---

## Validierung

Nach Abschluss:
```bash
python .agents/skills/spec-driven-development/scripts/validate_specs.py
```
