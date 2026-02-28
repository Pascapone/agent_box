# Frontend Components

Stand: 2026-02-28  
Status: Komponenten-Dokumentation fuer Backend-Integration

## 1. Uebersicht

Dieses Dokument beschreibt alle verfuegbaren React-Komponenten fuer das Frontend der "Agent in a Box" Electron-App. Es dient als Referenz fuer das Backend-Team zur Integration von Daten und Funktionalitaet.

**Tech-Stack:**
- React 19 + TypeScript
- Tailwind CSS
- Material Symbols Icons
- Design-Tokens: `Industrial Terminal UI` (siehe `design/design-system.md`)

---

## 2. Layout-Komponenten

### 2.1 MainLayout

**Pfad:** `src/renderer/src/components/layout/MainLayout.tsx`

```tsx
interface MainLayoutProps {
  children: React.ReactNode
  sidebar?: React.ReactNode
  header?: React.ReactNode
  footer?: React.ReactNode
}
```

**Beschreibung:**  
Hauptlayout-Shell mit Sidebar (links), Header (oben), Content (mitte) und Footer (unten). Wrappt die gesamte Applikation.

**Props:**
| Prop | Typ | Pflicht | Beschreibung |
|------|-----|---------|--------------|
| `children` | `ReactNode` | Ja | Hauptinhalt (Page-Komponente) |
| `sidebar` | `ReactNode` | Nein | Sidebar-Komponente |
| `header` | `ReactNode` | Nein | Header-Komponente |
| `footer` | `ReactNode` | Nein | Footer-Komponente |

---

### 2.2 Sidebar

**Pfad:** `src/renderer/src/components/layout/Sidebar.tsx`

```tsx
interface NavItem {
  id: string
  label: string
  icon: string  // Material Symbol Name
}

interface SidebarProps {
  items: NavItem[]
  activeId: string
  onItemClick: (id: string) => void
  userName?: string
  userStatus?: 'online' | 'offline'
}
```

**Beschreibung:**  
Vertikale Navigation mit Logo, Nav-Items und User-Bereich.

**Props:**
| Prop | Typ | Pflicht | Beschreibung |
|------|-----|---------|--------------|
| `items` | `NavItem[]` | Ja | Array der Navigationseintraege |
| `activeId` | `string` | Ja | ID des aktiven Nav-Items |
| `onItemClick` | `(id: string) => void` | Ja | Callback bei Klick auf Nav-Item |
| `userName` | `string` | Nein | Angezeigter Benutzername |
| `userStatus` | `'online' \| 'offline'` | Nein | Online-Status des Users |

---

### 2.3 Header

**Pfad:** `src/renderer/src/components/layout/Header.tsx`

```tsx
interface HeaderProps {
  title: string
  subtitle?: string
  kpis?: Array<{ label: string; value: string; variant?: 'default' | 'success' | 'warning' | 'error' }>
  actions?: React.ReactNode
}
```

**Beschreibung:**  
Obere Header-Leiste mit Titel, KPIs und Aktionsbuttons.

**Props:**
| Prop | Typ | Pflicht | Beschreibung |
|------|-----|---------|--------------|
| `title` | `string` | Ja | Seitentitel |
| `subtitle` | `string` | Nein | Untertitel/Beschreibung |
| `kpis` | `Array<{label, value, variant?}>` | Nein | Key-Performance-Indikatoren |
| `actions` | `ReactNode` | Nein | Button(s) fuer primaere Aktionen |

---

### 2.4 Footer

**Pfad:** `src/renderer/src/components/layout/Footer.tsx`

```tsx
interface FooterProps {
  status?: 'nominal' | 'warning' | 'error'
  statusText?: string
  uptime?: string
  version?: string
  networkInfo?: string
}
```

**Beschreibung:**  
Untere Statusleiste mit System-Status, Uptime und Versionsinfo.

**Props:**
| Prop | Typ | Pflicht | Beschreibung |
|------|-----|---------|--------------|
| `status` | `'nominal' \| 'warning' \| 'error'` | Nein | System-Status |
| `statusText` | `string` | Nein | Status-Text |
| `uptime` | `string` | Nein | System-Uptime |
| `version` | `string` | Nein | App-Version |
| `networkInfo` | `string` | Nein | Netzwerk-Information |

---

## 3. UI-Komponenten

### 3.1 Button

**Pfad:** `src/renderer/src/components/ui/Button.tsx`

```tsx
interface ButtonProps {
  variant?: 'primary' | 'secondary' | 'destructive' | 'text'
  size?: 'sm' | 'md' | 'lg'
  icon?: string  // Material Symbol Name
  iconPosition?: 'left' | 'right'
  disabled?: boolean
  loading?: boolean
  children: React.ReactNode
  onClick?: () => void
}
```

**Varianten:**
| Variante | Aussehen |
|----------|----------|
| `primary` | Gruener Hintergrund (#39FF14), schwarzer Text, Glow-Effekt |
| `secondary` | Dunkler Hintergrund, Border, weisser Text |
| `destructive` | Rote Textfarbe, kein Hintergrund |
| `text` | Nur Text, keine Border |

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| `variant` | `string` | `'primary'` | Button-Stil |
| `size` | `string` | `'md'` | Groesse |
| `icon` | `string` | - | Material Symbol Icon-Name |
| `iconPosition` | `string` | `'left'` | Icon-Position |
| `disabled` | `boolean` | `false` | Deaktiviert |
| `loading` | `boolean` | `false` | Ladezustand |
| `children` | `ReactNode` | - | Button-Text/Inhalt |
| `onClick` | `function` | - | Click-Handler |

---

### 3.2 StatusDot

**Pfad:** `src/renderer/src/components/ui/StatusDot.tsx`

```tsx
interface StatusDotProps {
  status: 'running' | 'stopped' | 'error' | 'idle'
  animated?: boolean
  size?: 'sm' | 'md' | 'lg'
}
```

**Status-Farben:**
| Status | Farbe | Effekt |
|--------|-------|--------|
| `running` | `#39FF14` (Gruen) | Glow + Pulse Animation |
| `stopped` | `#64748B` (Grau) | Kein Effekt |
| `error` | `#EF4444` (Rot) | Glow + Ping Animation |
| `idle` | `#EAB308` (Gelb) | Border only |

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| `status` | `string` | - | Status-Wert |
| `animated` | `boolean` | `true` | Animation aktivieren |
| `size` | `string` | `'md'` | Groesse |

---

### 3.3 StatusBadge

**Pfad:** `src/renderer/src/components/ui/StatusBadge.tsx`

```tsx
interface StatusBadgeProps {
  status: 'running' | 'stopped' | 'error' | 'idle'
  label?: string
  showDot?: boolean
}
```

**Beschreibung:**  
Kombiniert StatusDot mit Text-Label.

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| `status` | `string` | - | Status-Wert |
| `label` | `string` | - | Angezeigter Text (falls nicht gesetzt: Status-Name) |
| `showDot` | `boolean` | `true` | Dot anzeigen |

---

### 3.4 FilterChip

**Pfad:** `src/renderer/src/components/ui/FilterChip.tsx`

```tsx
interface FilterChipProps {
  label: string
  value?: string
  icon?: string
  options?: Array<{ value: string; label: string }>
  onSelect?: (value: string) => void
}
```

**Beschreibung:**  
Filter-Chip fuer Toolbar mit optionalem Dropdown.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `label` | `string` | Chip-Label |
| `value` | `string` | Aktueller Wert |
| `icon` | `string` | Material Symbol Icon |
| `options` | `Array` | Dropdown-Optionen |
| `onSelect` | `function` | Callback bei Auswahl |

---

### 3.5 SearchInput

**Pfad:** `src/renderer/src/components/ui/SearchInput.tsx`

```tsx
interface SearchInputProps {
  placeholder?: string
  value?: string
  onChange?: (value: string) => void
}
```

**Beschreibung:**  
Such-Input mit Such-Icon.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `placeholder` | `string` | Placeholder-Text |
| `value` | `string` | Input-Wert |
| `onChange` | `function` | Change-Callback |

---

### 3.6 Card

**Pfad:** `src/renderer/src/components/ui/Card.tsx`

```tsx
interface CardProps {
  title: string
  subtitle?: string
  icon?: string
  statusBadge?: string
  progress?: number  // 0-100
  progressLabel?: string
  progressVariant?: 'success' | 'warning' | 'error'
  children?: React.ReactNode
  onClick?: () => void
}
```

**Beschreibung:**  
Card-Komponente fuer MCP-Tools und aehnliche Inhalte.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `title` | `string` | Card-Titel |
| `subtitle` | `string` | Untertitel/Beschreibung |
| `icon` | `string` | Material Symbol Icon |
| `statusBadge` | `string` | Status-Badge Text |
| `progress` | `number` | Progress-Bar Wert (0-100) |
| `progressLabel` | `string` | Progress-Label |
| `progressVariant` | `string` | Progress-Bar Farbe |
| `children` | `ReactNode` | Zusaetzlicher Inhalt |
| `onClick` | `function` | Click-Handler |

---

### 3.7 AddCard

**Pfad:** `src/renderer/src/components/ui/AddCard.tsx`

```tsx
interface AddCardProps {
  label: string
  onClick?: () => void
}
```

**Beschreibung:**  
Gestrichelte "Add new" Card.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `label` | `string` | Angezeigter Text |
| `onClick` | `function` | Click-Handler |

---

### 3.8 ProgressBar

**Pfad:** `src/renderer/src/components/ui/ProgressBar.tsx`

```tsx
interface ProgressBarProps {
  value: number  // 0-100
  variant?: 'success' | 'warning' | 'error'
  showLabel?: boolean
  label?: string
}
```

**Beschreibung:**  
Progress-Bar mit semantischen Farben.

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| `value` | `number` | - | Fortschritt (0-100) |
| `variant` | `string` | `'success'` | Farbe |
| `showLabel` | `boolean` | `false` | Label anzeigen |
| `label` | `string` | - | Custom Label |

---

### 3.9 Input

**Pfad:** `src/renderer/src/components/ui/Input.tsx`

```tsx
interface InputProps {
  label?: string
  placeholder?: string
  value?: string
  type?: 'text' | 'password' | 'number'
  disabled?: boolean
  error?: string
  min?: number
  max?: number
  onChange?: (value: string) => void
}
```

**Beschreibung:**  
Text-Input fuer Formulare (Settings).

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `label` | `string` | Input-Label |
| `placeholder` | `string` | Placeholder |
| `value` | `string` | Input-Wert |
| `type` | `string` | Input-Typ |
| `disabled` | `boolean` | Deaktiviert |
| `error` | `string` | Fehlermeldung |
| `min` | `number` | Mindestwert (fuer type="number") |
| `max` | `number` | Maximalwert (fuer type="number") |
| `onChange` | `function` | Change-Callback |

---

### 3.10 Table

**Pfad:** `src/renderer/src/components/ui/Table.tsx`

```tsx
interface TableColumn<T> {
  key: keyof T | string
  header: string
  width?: string
  render?: (value: T[keyof T], row: T) => React.ReactNode
}

interface TableProps<T> {
  columns: TableColumn<T>[]
  data: T[]
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string
}
```

**Beschreibung:**  
Generische Tabelle mit Custom-Rendering.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `columns` | `TableColumn[]` | Spalten-Definition |
| `data` | `T[]` | Daten-Array |
| `onRowClick` | `function` | Row-Click-Handler |
| `rowClassName` | `function` | Custom Row-Class |

---

### 3.11 Chip

**Pfad:** `src/renderer/src/components/ui/Chip.tsx`

```tsx
interface ChipProps {
  label: string
  variant?: 'default' | 'success' | 'warning' | 'error'
}
```

**Beschreibung:**  
Kleines Label/Tag fuer MCP-Tools etc.

**Props:**
| Prop | Typ | Beschreibung |
|------|-----|--------------|
| `label` | `string` | Chip-Text |
| `variant` | `string` | Farbvariante |

---

## 4. Page-Komponenten

### 4.1 WorkspacesPage

**Pfad:** `src/renderer/src/pages/WorkspacesPage.tsx`

```tsx
interface Workspace {
  id: string
  name: string
  description?: string
  status: 'running' | 'stopped' | 'error' | 'idle'
  baseImage: string
  uptime?: string
  mcpTools?: string[]
}

interface WorkspacesPageProps {
  workspaces: Workspace[]
  stoppingIds?: Set<string>
  onConnect: (id: string) => void
  onStart: (id: string) => void
  onStop: (id: string) => void
  onDelete: (id: string) => void
  onCreate: () => void
  onRefresh: () => void
}
```

**Beschreibung:**  
Workspace-Liste mit Filter-Toolbar, Tabelle und Aktionen.

**Enthaltene UI-Komponenten:**
- Header (mit KPIs und Create-Button)
- FilterToolbar (Status, Base Image, Search)
- Table (Workspace-Liste)
- StatusBadge (pro Zeile)
- Button (Actions pro Zeile)

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| `workspaces` | `Workspace[]` | - | Array der Workspaces |
| `stoppingIds` | `Set<string>` | `new Set()` | IDs der Workspaces, die gerade gestoppt werden (zeigt Loading-Spinner) |
| `onConnect` | `(id: string) => void` | - | Callback fuer Connect-Aktion |
| `onStart` | `(id: string) => void` | - | Callback fuer Start-Aktion |
| `onStop` | `(id: string) => void` | - | Callback fuer Stop-Aktion |
| `onDelete` | `(id: string) => void` | - | Callback fuer Delete-Aktion |
| `onCreate` | `() => void` | - | Callback fuer Create-Aktion |
| `onRefresh` | `() => void` | - | Callback fuer Refresh-Aktion |

---

### 4.2 McpToolsPage

**Pfad:** `src/renderer/src/pages/McpToolsPage.tsx`

```tsx
interface McpTool {
  id: string
  name: string
  description?: string
  status: 'active' | 'idle' | 'error'
  icon?: string
  load?: number  // 0-100
  quota?: number  // 0-100
}

interface McpToolsPageProps {
  tools: McpTool[]
  onAddTool: () => void
  onToolClick: (id: string) => void
}
```

**Beschreibung:**  
MCP-Tools als Card-Grid mit "Add new" Card.

**Enthaltene UI-Komponenten:**
- Header
- Card (pro Tool)
- AddCard
- ProgressBar (Load/Quota)
- StatusBadge

---

### 4.3 SettingsPage

**Pfad:** `src/renderer/src/pages/SettingsPage.tsx`

```tsx
interface Settings {
  dockerStatus: 'running' | 'stopped' | 'error'
  vscodePath: string
  vscodeAutoDetect: boolean
  defaultBaseImage: string
  defaultWorkspacePath: string
}

interface SettingsPageProps {
  settings: Settings
  onUpdate: (settings: Partial<Settings>) => void
  onRefreshDocker: () => void
  onDetectVscode: () => void
}
```

**Beschreibung:**  
Settings-Formular mit verschiedenen Sektionen.

**Enthaltene UI-Komponenten:**
- Header
- Input (diverse Einstellungen)
- Button (Refresh, Auto-Detect)
- StatusBadge (Docker Status)

---

## 5. App-Komponente

**Pfad:** `src/renderer/src/App.tsx`

```tsx
type PageId = 'workspaces' | 'mcp-tools' | 'settings'

interface AppState {
  currentPage: PageId
}
```

**Beschreibung:**  
Hauptkomponente mit Navigation-State. Rendert die entsprechende Page basierend auf `currentPage`.

**Navigation:**
- `workspaces` → WorkspacesPage
- `mcp-tools` → McpToolsPage
- `settings` → SettingsPage

---

## 6. Design-Tokens (Tailwind Config)

```js
// tailwind.config.js
module.exports = {
  theme: {
    extend: {
      colors: {
        canvas: '#121212',
        surface: '#1E1E1E',
        elevated: '#0F0F0F',
        border: '#333333',
        primary: '#39FF14',
        warning: '#EAB308',
        error: '#EF4444',
        info: '#94A3B8',
        'text-primary': '#F1F5F9',
        'text-secondary': '#888888',
        'text-muted': '#64748B',
      },
      fontFamily: {
        ui: ['Work Sans', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 10px rgba(57, 255, 20, 0.5)',
        'glow-error': '0 0 10px rgba(239, 68, 68, 0.5)',
      },
      spacing: {
        '18': '4.5rem',  // Header height
        '8': '2rem',     // Footer height
      },
    },
  },
}
```

---

## 7. Dateistruktur

```
src/renderer/src/
├── App.tsx                    # Hauptkomponente mit Navigation
├── main.tsx                   # React Entry Point
├── styles.css                 # Tailwind + Custom Styles
├── components/
│   ├── layout/
│   │   ├── MainLayout.tsx     # Shell-Layout
│   │   ├── Sidebar.tsx        # Navigation
│   │   ├── Header.tsx         # Top Bar
│   │   └── Footer.tsx         # Status Bar
│   └── ui/
│       ├── Button.tsx         # Button-Varianten
│       ├── StatusDot.tsx      # Status-Indikator
│       ├── StatusBadge.tsx    # Status + Label
│       ├── FilterChip.tsx     # Filter-Chip
│       ├── SearchInput.tsx    # Such-Input
│       ├── Card.tsx           # Card-Komponente
│       ├── AddCard.tsx        # "Add new" Card
│       ├── ProgressBar.tsx    # Progress-Bar
│       ├── Input.tsx          # Form-Input
│       ├── Table.tsx          # Generische Tabelle
│       └── Chip.tsx           # Tag/Label
└── pages/
    ├── WorkspacesPage.tsx     # Workspaces-Ansicht
    ├── McpToolsPage.tsx       # MCP-Tools-Ansicht
    └── SettingsPage.tsx       # Settings-Ansicht
```

---

## 8. Backend-Integration

### Props-Pattern

Alle Page-Komponenten erwarten ihre Daten als Props. Das Backend muss:

1. **Daten bereitstellen** (via IPC oder State-Management)
2. **Callbacks implementieren** fuer Aktionen (onStart, onStop, etc.)
3. **State-Updates triggern** bei Datenaenderungen

### Beispiel: WorkspacesPage Integration

```tsx
// In App.tsx oder State-Container
const [workspaces, setWorkspaces] = useState<Workspace[]>([])

useEffect(() => {
  // IPC-Call um Workspaces zu laden
  window.api.getWorkspaces().then(setWorkspaces)
}, [])

const handleStart = async (id: string) => {
  await window.api.startWorkspace(id)
  const updated = await window.api.getWorkspaces()
  setWorkspaces(updated)
}

return (
  <WorkspacesPage
    workspaces={workspaces}
    onStart={handleStart}
    onStop={handleStop}
    // ...
  />
)
```

---

## 9. Wichtige Hinweise

1. **TypeScript-Types:** Alle Interfaces sind in den Komponenten-Dateien definiert und koennen importiert werden.

2. **Material Symbols:** Icons werden ueber `<span className="material-symbols-outlined">icon_name</span>` verwendet.

3. **Responsive:** Die Komponenten sind fuer Desktop (Electron) optimiert. Mobile Breakpoints existieren, sind aber nicht primar.

4. **Dark Mode:** Das Design ist ausschliesslich Dark Mode. Keine Light-Mode-Unterstuetzung noetig.

5. **Animations:** Status-Dots haben Pulse/Ping-Animationen. Diese koennen via `animated={false}` deaktiviert werden.
