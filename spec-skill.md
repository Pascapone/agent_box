# 📘 Spec-Richtlinie (SDD) für unser Repository

## 1. Grundprinzipien

### 1.1 Single Source of Truth (SSOT)

* Jede Spec-Datei beschreibt **immer den aktuell gültigen Soll-Zustand**.
* Es gibt **keine Änderungs-Specs**, keine Delta-Dokumente.
* Änderungen werden direkt in der jeweiligen Spec vorgenommen.
* Die Historie wird ausschließlich über **Git (Version Control)** nachvollzogen.
* Eine Spec ist verbindlich für:

  * Implementierung
  * Tests
  * Architekturentscheidungen
  * Reviews

Wenn Code und Spec divergieren, gilt:
👉 **Die Spec ist korrekt – der Code ist anzupassen.**

---

## 2. Dateiformat & Struktur

Alle Spezifikationen sind:

* Markdown-Dateien (`.md`)
* gespeichert unter `specs/`
* mit einem verpflichtenden YAML-Header
* gefolgt von strukturiertem Markdown-Content

Beispielpfad:

```
specs/core-authentication/spec.md
specs/payment-processing/spec.md
specs/index.md
```

---

## 3. YAML-Header (Pflicht)

Jede Spec-Datei beginnt mit einem YAML-Header, begrenzt durch drei Bindestriche:

```markdown
---
id: core-authentication
title: Core Authentication
status: active
owner: platform-team
created: 2026-02-28
updated: 2026-03-01
version: 1.2.0
scope: core   # core | feature | module
tags:
  - auth
  - security

# Strukturbeziehungen
parents:
  - system-core

children:
  - oauth-extension
  - mfa-extension

# Abhängigkeiten
depends_on:
  - user-model
  - session-management

# Backlinks (werden synchron gehalten)
used_by:
  - payment-processing

index: specs/index.md
---
```

---

## 4. Bedeutung der Header-Felder

| Feld      | Bedeutung                                      |
| --------- | ---------------------------------------------- |
| `id`      | Eindeutiger Identifier (kebab-case)            |
| `title`   | Menschlich lesbarer Titel                      |
| `status`  | draft / active / deprecated                    |
| `owner`   | Verantwortliches Team oder Person              |
| `created` | Erstellungsdatum                               |
| `updated` | Letzte inhaltliche Änderung                    |
| `version` | SemVer-ähnlich; Major bei Breaking Spec Change |
| `scope`   | core / feature / module                        |
| `tags`    | Freie Klassifikation                           |

### Strukturbeziehungen

* `parents`: Übergeordnete Specs (Hierarchie)
* `children`: Untergeordnete Specs
* `depends_on`: Harte fachliche/technische Abhängigkeiten
* `used_by`: Andere Specs, die diese Spec referenzieren
* `index`: Pfad zur zentralen Indexdatei

---

## 5. Konsistenzregeln (sehr wichtig)

Diese Beziehungen müssen **symmetrisch konsistent** sein:

* Wenn A `children: B` enthält →
  dann muss B `parents: A` enthalten.

* Wenn A `depends_on: B` enthält →
  dann muss B `used_by: A` enthalten.

Die Index-Datei dient als Kontrollinstanz zur Überprüfung dieser Konsistenz.

---

## 6. Markdown-Body Struktur (verbindlich)

Nach dem YAML-Header folgt strukturierter Markdown-Content.

### Empfohlene Standardstruktur

```markdown
# <Titel>

## 1. Kontext
Problemstellung, Motivation, fachlicher Hintergrund.

## 2. Ziele
- Ziel 1
- Ziel 2

## 3. Nicht-Ziele
- Explizit ausgeschlossene Punkte

## 4. Glossar
Begriff | Definition

## 5. Anforderungen

### R1 – Beschreibung
- Details
- Edge Cases
- Fehlerfälle

### R2 – Beschreibung
...

## 6. Akzeptanzkriterien
- AC1
- AC2

## 7. Schnittstellen & Verträge
APIs, Events, Datenformate (nur als Vertrag, keine Implementierung).

## 8. Datenmodell & Zustände
Entitäten, Invarianten, State-Transitions.

## 9. Constraints
Performance, Security, Compliance, UX etc.

## 10. Risiken
- Risiko 1
- Mitigation

## 11. Offene Punkte
- Frage 1
- Frage 2
```

---

## 7. Die Index-Datei (`specs/index.md`)

Die Index-Datei ist:

* ebenfalls Markdown
* ohne YAML-Header (optional möglich, aber nicht erforderlich)
* der Navigations- und Strukturanker des gesamten Spec-Systems

### Inhalte des Index

#### 7.1 Spec Registry Tabelle

```markdown
| id | title | status | scope | parents | children | depends_on |
|----|-------|--------|-------|---------|----------|------------|
| system-core | System Core | active | core | - | core-authentication | - |
| core-authentication | Core Authentication | active | core | system-core | oauth-extension | user-model |
```

#### 7.2 Hierarchischer Baum

```markdown
System Core
└── Core Authentication
    ├── OAuth Extension
    └── MFA Extension
```

#### 7.3 Dependency Map

```markdown
Core Authentication
→ depends on: user-model, session-management
→ used by: payment-processing
```

---

## 8. Multi-Spec-Projekte

Wenn das System wächst:

* Core-Specs definieren fundamentale Domänen
* Feature-Specs hängen sich unter Core-Specs
* Module können eigenständige Sub-Hierarchien bilden

Beispielstruktur:

```
specs/
├── index.md
├── system-core/
│   └── spec.md
├── core-authentication/
│   └── spec.md
├── payment-processing/
│   └── spec.md
```

Jede Spec ist:

* vollständig für ihren Bereich
* eindeutig referenzierbar
* isoliert verständlich
* aber strukturell eingebettet

---

## 9. Lifecycle einer Spec

1. Spec wird erstellt.
2. Spec wird reviewed.
3. Implementierung erfolgt basierend auf der Spec.
4. Änderungen werden direkt in der Spec eingepflegt.
5. Git dokumentiert jede Änderung.

Es gibt:

* keine Änderungs-Specs
* keine Historienkapitel
* keine “v1 vs v2”-Dokumente

Nur:
👉 **Der aktuelle gültige Zustand.**

---

## 10. Stilregeln

* Präzise Sprache
* Keine Ambiguitäten
* Keine unnötigen Implementierungsdetails
* Testbare Aussagen
* Konsistente Terminologie
* Keine Prosa-Romane
* Keine impliziten Annahmen