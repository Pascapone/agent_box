# Designdokument: Agent in a Box

Stand: 2026-02-27  
Quelle: `design/design.html`, `design/image.png`

## 1. Ziel und Scope

Dieses Dokument beschreibt den visuellen Stil fuer die Desktop-App von Agent in a Box.  
Es ist bewusst **frameworkagnostisch** und dient als Basis fuer spaetere Implementierungen (z. B. React, Vue, Electron + beliebiges CSS-System).

Nicht Teil dieses Dokuments:
- finale Informationsarchitektur
- exakte Routing-Struktur
- konkrete Framework- oder Library-APIs

## 2. Stilrichtung

Leitstil: **Industrial Terminal UI**

Merkmale:
- dunkle, technische Oberflaechen
- monospace-getriebene Daten- und Statusdarstellung
- hohe Informationsdichte bei klaren Hierarchien
- Neon-Lime als starke Akzentfarbe
- subtile Tech-Effekte (Glow, Scanline, feines Grid-Raster)

## 3. Designprinzipien

1. `Signal before decoration`: Status und Handlungsmoeglichkeiten muessen sofort erkennbar sein.
2. `Contrast by intent`: Kontraste fuer Funktion, nicht fuer reine Dekoration.
3. `Token first`: Farben, Abstaende und Typografie nur ueber zentrale Tokens.
4. `Density with order`: Hohe Dichte ist erlaubt, solange Raster und Alignment strikt sind.
5. `State clarity`: Jede Interaktion hat klaren Default-, Hover-, Active-, Disabled- und Error-Zustand.

## 4. Design Tokens

## 4.1 Farben

### Core

| Token | Hex | Verwendung |
|---|---|---|
| `color.bg.canvas` | `#121212` | App-Hintergrund |
| `color.bg.surface` | `#1E1E1E` | Karten, Panels, Sidebar-Inhalte |
| `color.bg.elevated` | `#0F0F0F` | Toolbars, Inputs, Chips |
| `color.border.default` | `#333333` | Standard-Rahmen und Trennlinien |
| `color.text.primary` | `#F1F5F9` | Haupttext auf dunklem Hintergrund |
| `color.text.secondary` | `#888888` | Sekundaertext, Metadaten |
| `color.text.muted` | `#64748B` | deaktivierte oder passive Inhalte |
| `color.accent.primary` | `#39FF14` | Primaerer Akzent, positive CTA |

### Semantik

| Token | Hex | Verwendung |
|---|---|---|
| `color.state.success` | `#39FF14` | Running, Erfolg |
| `color.state.warning` | `#EAB308` | Idle, Warnung |
| `color.state.error` | `#EF4444` | Fehler, destruktive Hinweise |
| `color.state.info` | `#94A3B8` | neutrale Info/gestoppt |

### Effekte

| Token | Wert | Verwendung |
|---|---|---|
| `shadow.glow.primary` | `0 0 10px rgba(57, 255, 20, 0.5)` | Akzent-Glow |
| `shadow.glow.error` | `0 0 10px rgba(239, 68, 68, 0.5)` | Error-Glow |
| `overlay.scanline` | `linear-gradient(...)` mit 4px Pattern, 15% Opacity | optionales Terminal-Overlay |

## 4.2 Typografie

Primare Schriften:
- `font.ui`: Work Sans, sans-serif fallback
- `font.mono`: JetBrains Mono, monospace fallback

Rollen:
- Headings und allgemeine UI-Labels: `font.ui`
- IDs, Tabellenwerte, Statustexte, technische Labels: `font.mono`

Typografische Regeln:
- Uppercase nur fuer technische Labels und Tabellen-Header
- leichte Tracking-Erhoehung bei kleinen Mono-Labels
- klare Weight-Hierarchie: 400 (normal), 500 (mittel), 700 (betont)

## 4.3 Spacing, Radius, Border

Spacing-Skala (px): `4, 8, 12, 16, 24, 32`

Empfohlene Abstaende:
- Zwischen Icon und Label: `8`
- Kompakt-Controls (Filter/Chips): `8-12`
- Panel-Innenabstand: `16`
- Bereichsabstand (Section zu Section): `24-32`

Radii:
- Standard: `4`
- Groessere Card-Radien: `6-8` (optional, sparsam)

Border:
- Standardstaerke: `1px`
- Stil: solide, dunkle Grautoene (`color.border.default`)
- Dotted/Dashed nur fuer "Add new" oder Platzhalterflaechen

## 5. Layout-Spezifikation (visueller Rahmen)

- Fixe linke Sidebar, vertikal strukturiert
- Oberer Header fuer Titel, KPIs und Primaeraktionen
- Sekundaere Toolbar fuer Filter und Suche
- Hauptinhalt als scrollbare Datenflaeche (Tabelle + Karten)
- Schmale Footer-Statusleiste fuer Laufzeit- und Netzwerkdaten

Hinweis: Diese Aufteilung beschreibt den Stilrahmen, nicht die finalen Produkt-Screens.

## 6. Komponentenrichtlinien

## 6.1 Navigation (Sidebar)
- Aktiver Eintrag: dunkle Surface + Akzent-Border + Akzenttext/Icon
- Inaktive Eintraege: `text.secondary`, bei Hover Aufhellung Richtung `text.primary`
- Technische Gruppenueberschriften in kleiner Mono-Schrift

## 6.2 Buttons
- `primary`: Akzentflaeche (`color.accent.primary`) + dunkler Text
- `secondary`: dunkle Flaeche + Border
- `destructive` (textuell): Error-Farbe ohne flaechigen Hintergrund
- Hover: Border/Glow verstaerken, keine abrupten Farbwechsel
- Disabled: reduzierte Opacity + keine Glow-Effekte

## 6.3 Tabelle / Listenzeilen
- Header: uppercase Mono, hoher Kontrast gegen Body
- Zeilen: horizontale Trennlinien + dezente Hover-Flaeche
- Statuszelle: farbiger Dot + Label als Duo, nie nur Farbe
- Fehlerzeilen: zusaetzliche rot getoente Zeilenflaeche

## 6.4 Cards (z. B. Tool-Registry)
- dunkle Surface, klare Border, kompakter Informationsaufbau
- Status-Badge oben rechts
- Progress-Bar mit semantischer Farbe
- "Add new" als gestrichelte/gedimmte Karte mit Plus-Symbol

## 6.5 Inputs / Filter-Chips
- dunkler Input-Hintergrund mit 1px Border
- Prefix-Icons erlaubt (Suche, Filter)
- Focus klar sichtbar (Accent-Border oder Focus-Ring)

## 7. Interaktions- und Motion-Regeln

Animationen nur funktional:
- kurze Transitionen (`120-200ms`) fuer Hover/Focus
- Pulse nur bei wirklich live relevanten Statuspunkten
- kein dauerhaftes starkes Blinken grosser Flaechen

Empfohlene Easing:
- `ease-out` fuer Hover
- `ease-in-out` fuer Statuswechsel

## 8. Accessibility-Basis

- Kontrastziel: mindestens WCAG AA fuer normalen Fliesstext
- Status nie nur ueber Farbe vermitteln (immer Icon, Dot oder Textlabel dazu)
- Fokusindikator immer sichtbar
- Klickziele fuer Hauptaktionen gross genug (mindestens 36px Hoehe empfohlen)

## 9. Token-Export (Beispiel, frameworkneutral)

```json
{
  "color": {
    "bg": { "canvas": "#121212", "surface": "#1E1E1E", "elevated": "#0F0F0F" },
    "text": { "primary": "#F1F5F9", "secondary": "#888888", "muted": "#64748B" },
    "border": { "default": "#333333" },
    "accent": { "primary": "#39FF14" },
    "state": { "success": "#39FF14", "warning": "#EAB308", "error": "#EF4444", "info": "#94A3B8" }
  },
  "font": {
    "ui": "Work Sans, sans-serif",
    "mono": "JetBrains Mono, monospace"
  },
  "radius": { "sm": 4, "md": 6 },
  "spacing": [4, 8, 12, 16, 24, 32],
  "shadow": {
    "glowPrimary": "0 0 10px rgba(57, 255, 20, 0.5)",
    "glowError": "0 0 10px rgba(239, 68, 68, 0.5)"
  },
  "motion": { "fast": "120ms", "normal": "200ms" }
}
```

## 10. Mapping auf eure App-Bereiche

- `Workspaces`: datenlastige Liste/Tabelle mit klaren Statusindikatoren und primaren Row-Actions
- `MCP Tools`: Karten + Registry-Darstellung mit Tool-Status und Last/Quota-Indikatoren
- `Settings`: dunkle Form-Sektionen mit klaren Labels, Inputs und sekundaren Aktionsbuttons

Damit bleibt die visuelle Sprache konsistent, auch wenn spaeter neue Bereiche oder IDE-Typen hinzukommen.
