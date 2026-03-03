import { spawn } from 'node:child_process'
import type {
  RawWindowDebugDiagnostic,
  RawWindowDebugEntry,
  RawWindowDebugSnapshot,
  WindowBounds,
  WindowInventoryEntry,
  WindowKind
} from '../../../shared/contracts'
import { AppError } from '../domain/errors'

interface RawWindowEntry {
  hwnd: string
  pid: number
  processName: string
  title: string
  isVisible: boolean
  titleLength: number
  hasBounds: boolean
  left: number
  top: number
  width: number
  height: number
}

interface ClassificationResult {
  kind: WindowKind | null
  reason: string
}

interface RawWindowsScriptEnvelope {
  ok: boolean
  count?: number
  entries?: unknown[]
  error?: string
  sessionId?: number
  strategy?: string
  languageMode?: string
  openInputDesktopError?: number
}

interface RawWindowsScanResult {
  entries: RawWindowEntry[]
  diagnostic: RawWindowDebugDiagnostic
}

interface CloseWindowResult {
  runtimeId: string
  status: 'closed' | 'not_found' | 'failed'
  reason?: string
}

const TERMINAL_PROCESS_TOKENS = [
  'powershell',
  'pwsh',
  'windowsterminal',
  'conhost',
  'cmd',
  'openconsole',
  'wezterm',
  'alacritty',
  'mintty'
]

const VSCODE_PROCESS_TOKENS = [
  'code',
  'vscodium',
  'cursor',
  'windsurf'
]

const VSCODE_TITLE_TOKENS = [
  'visual studio code',
  'vscodium',
  'cursor',
  'windsurf'
]

export class WindowManager {
  async getInventory(workspaceName: string, containerName: string): Promise<WindowInventoryEntry[]> {
    const raw = await this.getRawWindows({ includeUntitled: true })
    return raw.entries
      .map((entry) => this.classifyWindow(entry, workspaceName, containerName))
      .filter((entry): entry is WindowInventoryEntry => entry !== null)
  }

  async getRawWindowDebug(workspaceName: string, containerName: string): Promise<RawWindowDebugSnapshot> {
    const raw = await this.getRawWindows({
      allowNonPositiveBounds: true,
      includeInvisible: true,
      includeUntitled: true
    })
    const entries = raw.entries.map((entry) => {
      const classification = this.detectWindowKind(entry, workspaceName, containerName)
      return {
        hwnd: entry.hwnd,
        pid: entry.pid,
        processName: entry.processName,
        title: entry.title,
        bounds: {
          left: entry.left,
          top: entry.top,
          width: entry.width,
          height: entry.height
        },
        isVisible: entry.isVisible,
        titleLength: entry.titleLength,
        hasBounds: entry.hasBounds,
        matchedKind: classification.kind,
        matchReason: classification.reason
      }
    })
    return {
      entries,
      diagnostic: raw.diagnostic
    }
  }

  private async getRawWindows(options?: {
    allowNonPositiveBounds?: boolean
    includeInvisible?: boolean
    includeUntitled?: boolean
  }): Promise<RawWindowsScanResult> {
    if (process.platform !== 'win32') {
      return {
        entries: [],
        diagnostic: {
          count: 0,
          strategy: 'unsupported-platform'
        }
      }
    }
    const includeInvisible = options?.includeInvisible === true
    const includeUntitled = options?.includeUntitled === true

    const script = `
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;

public class Win32Enum {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  private const uint DESKTOP_READOBJECTS = 0x0001;

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool EnumDesktopWindows(IntPtr hDesktop, EnumWindowsProc enumProc, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr OpenInputDesktop(uint dwFlags, bool fInherit, uint dwDesiredAccess);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool CloseDesktop(IntPtr hDesktop);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder strText, int maxCount);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  public class WindowInfo {
    public string Hwnd;
    public uint Pid;
    public string ProcessName;
    public string Title;
    public bool IsVisible;
    public int TitleLength;
    public bool HasRect;
    public int Left;
    public int Top;
    public int Width;
    public int Height;
  }

  public class EnumResult {
    public List<WindowInfo> Entries = new List<WindowInfo>();
    public string Strategy = "EnumWindows";
    public int OpenInputDesktopError = 0;
  }

  public static EnumResult Enumerate(bool includeInvisible, bool includeUntitled) {
    EnumResult result = new EnumResult();

    EnumWindowsProc callback = (hWnd, lParam) => {
      bool visible = IsWindowVisible(hWnd);
      if (!includeInvisible && !visible) return true;

      StringBuilder sb = new StringBuilder(1024);
      int len = GetWindowText(hWnd, sb, 1024);
      if (!includeUntitled && len <= 0) return true;
      string title = len > 0 ? sb.ToString() : "";
      if (title.StartsWith("Window Layout Manager")) return true;

      RECT rect;
      bool hasRect = GetWindowRect(hWnd, out rect);
      if (!hasRect) {
        rect.Left = 0;
        rect.Top = 0;
        rect.Right = 0;
        rect.Bottom = 0;
      }

      uint pid;
      GetWindowThreadProcessId(hWnd, out pid);

      WindowInfo info = new WindowInfo();
      info.Hwnd = hWnd.ToInt64().ToString();
      info.Pid = pid;
      try {
        info.ProcessName = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;
      } catch {
        info.ProcessName = "";
      }
      info.Title = title;
      info.IsVisible = visible;
      info.TitleLength = len;
      info.HasRect = hasRect;
      info.Left = rect.Left;
      info.Top = rect.Top;
      info.Width = rect.Right - rect.Left;
      info.Height = rect.Bottom - rect.Top;
      result.Entries.Add(info);
      return true;
    };

    IntPtr inputDesktop = OpenInputDesktop(0, false, DESKTOP_READOBJECTS);
    if (inputDesktop != IntPtr.Zero) {
      result.Strategy = "EnumDesktopWindows";
      try {
        EnumDesktopWindows(inputDesktop, callback, IntPtr.Zero);
      } finally {
        CloseDesktop(inputDesktop);
      }
    } else {
      result.OpenInputDesktopError = Marshal.GetLastWin32Error();
      result.Strategy = "EnumDesktopWindowsUnavailable";
    }

    if (result.Entries.Count == 0) {
      result.Strategy = result.Strategy + " -> EnumWindowsFallback";
      EnumWindows(callback, IntPtr.Zero);
    }

    return result;
  }
}
"@

try {
  $langMode = 'unknown'
  try {
    $langMode = [string]$ExecutionContext.SessionState.LanguageMode
  } catch {
    $langMode = 'unavailable'
  }
  $enum = [Win32Enum]::Enumerate(${includeInvisible ? '$true' : '$false'}, ${includeUntitled ? '$true' : '$false'})
  @{
    ok = $true
    count = $enum.Entries.Count
    sessionId = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
    strategy = $enum.Strategy
    languageMode = $langMode
    openInputDesktopError = $enum.OpenInputDesktopError
    entries = @($enum.Entries)
  } | ConvertTo-Json -Depth 6 -Compress
} catch {
  $langMode = 'unknown'
  try {
    $langMode = [string]$ExecutionContext.SessionState.LanguageMode
  } catch {
    $langMode = 'unavailable'
  }
  @{
    ok = $false
    error = $_.Exception.Message
    sessionId = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
    strategy = 'error'
    languageMode = $langMode
    openInputDesktopError = -1
    entries = @()
  } | ConvertTo-Json -Depth 6 -Compress
}
`

    try {
      const output = await this.runPowerShell(script)
      if (!output || output.trim() === '') {
        return {
          entries: [],
          diagnostic: {
            count: 0,
            strategy: 'empty-output'
          }
        }
      }

      const parsed = JSON.parse(output) as unknown
      const envelope = this.parseRawWindowsEnvelope(parsed)
      if (!envelope.ok) {
        throw new Error(envelope.error || 'PowerShell window enumeration failed.')
      }
      const entries = envelope.entries ?? []
      const diagnostic: RawWindowDebugDiagnostic = {
        count: Number.isFinite(envelope.count) ? Number(envelope.count) : entries.length,
        strategy: envelope.strategy ?? 'unknown',
        sessionId: Number.isFinite(envelope.sessionId) ? Number(envelope.sessionId) : undefined,
        languageMode: envelope.languageMode,
        openInputDesktopError: Number.isFinite(envelope.openInputDesktopError)
          ? Number(envelope.openInputDesktopError)
          : undefined
      }

      return {
        entries: entries
          .map((entry) => this.toRawEntry(entry, options))
          .filter((entry): entry is RawWindowEntry => entry !== null),
        diagnostic
      }
    } catch (error) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'Failed to read window inventory from OS.',
        technicalDetail: error instanceof Error ? error.message : String(error)
      })
    }
  }

  async applyBounds(assignments: Array<{ hwnd: string; bounds: WindowBounds }>): Promise<void> {
    if (process.platform !== 'win32' || assignments.length === 0) {
      return
    }

    const entries = assignments.map((assignment) => {
      const hwnd = Number.parseInt(assignment.hwnd, 10)
      if (!Number.isFinite(hwnd)) {
        return null
      }

      return `@{ Hwnd=${hwnd}; Left=${assignment.bounds.left}; Top=${assignment.bounds.top}; Width=${assignment.bounds.width}; Height=${assignment.bounds.height} }`
    }).filter((item): item is string => item !== null)

    if (entries.length === 0) {
      return
    }

    const script = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type @"
using System;
using System.Runtime.InteropServices;

public class Win32Set {
  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@

$targets = @(${entries.join(',')})

foreach ($target in $targets) {
  $hwnd = [IntPtr]::new([Int64]$target.Hwnd)
  [Win32Set]::ShowWindow($hwnd, 1) | Out-Null
  [Win32Set]::SetWindowPos($hwnd, [IntPtr]::Zero, $target.Left, $target.Top, $target.Width, $target.Height, 0x0004) | Out-Null
}

Write-Output "ok"
`

    try {
      await this.runPowerShell(script)
    } catch (error) {
      throw new AppError({
        category: 'IntegrationError',
        userMessage: 'Failed to apply window layout.',
        technicalDetail: error instanceof Error ? error.message : String(error)
      })
    }
  }

  async closeWindows(targets: Array<{ runtimeId: string; hwnd?: string; pid?: number }>): Promise<CloseWindowResult[]> {
    if (targets.length === 0) {
      return []
    }

    if (process.platform !== 'win32') {
      return targets.map((target) => ({
        runtimeId: target.runtimeId,
        status: 'failed',
        reason: 'unsupported-platform'
      }))
    }

    const payload = JSON.stringify(
      targets.map((target) => ({
        runtimeId: target.runtimeId,
        hwnd: target.hwnd ?? null,
        pid: target.pid ?? null
      }))
    )

    const script = `
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Runtime.InteropServices;

public class Win32Close {
  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@

$targets = @'
${payload}
'@ | ConvertFrom-Json

$results = @()
foreach ($target in $targets) {
  $status = 'failed'
  $reason = $null

  try {
    if ($null -ne $target.hwnd -and [string]$target.hwnd -ne '') {
      $hwnd = [IntPtr]::new([Int64]$target.hwnd)
      if ([Win32Close]::IsWindow($hwnd)) {
        if ([Win32Close]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)) {
          $status = 'closed'
        } else {
          $status = 'failed'
          $reason = 'wm_close_failed'
        }
      } else {
        $status = 'not_found'
        $reason = 'hwnd_not_found'
      }
    } elseif ($null -ne $target.pid) {
      $proc = Get-Process -Id ([int]$target.pid) -ErrorAction SilentlyContinue
      if ($null -eq $proc) {
        $status = 'not_found'
        $reason = 'pid_not_found'
      } else {
        $closed = $false
        try {
          $closed = $proc.CloseMainWindow()
        } catch {
          $closed = $false
        }

        if (-not $closed) {
          Stop-Process -Id ([int]$target.pid) -ErrorAction Stop
        }
        $status = 'closed'
      }
    } else {
      $status = 'failed'
      $reason = 'missing_hwnd_pid'
    }
  } catch {
    $status = 'failed'
    $reason = $_.Exception.Message
  }

  $results += @{
    runtimeId = [string]$target.runtimeId
    status = [string]$status
    reason = if ($null -eq $reason) { $null } else { [string]$reason }
  }
}

$results | ConvertTo-Json -Compress -Depth 5
`

    try {
      const output = await this.runPowerShell(script)
      const parsed = JSON.parse(output) as unknown
      return this.parseCloseWindowResults(parsed, targets)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return targets.map((target) => ({
        runtimeId: target.runtimeId,
        status: 'failed',
        reason: detail
      }))
    }
  }

  private toRawEntry(value: unknown, options?: { allowNonPositiveBounds?: boolean }): RawWindowEntry | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null
    }

    const row = value as Record<string, unknown>
    const hwnd = String(row.Hwnd ?? '')
    const processName = String(row.ProcessName ?? '')
    const title = String(row.Title ?? '')
    const pid = Number(row.Pid)
    const isVisible = row.IsVisible === undefined ? true : Boolean(row.IsVisible)
    const titleLength = Number(row.TitleLength ?? title.length)
    const hasBounds = row.HasRect === undefined ? true : Boolean(row.HasRect)
    const left = Number(row.Left)
    const top = Number(row.Top)
    const width = Number(row.Width)
    const height = Number(row.Height)

    if (!hwnd || !Number.isFinite(pid) || !Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(titleLength)) {
      return null
    }

    if (!options?.allowNonPositiveBounds && (!hasBounds || width <= 0 || height <= 0)) {
      return null
    }

    return {
      hwnd,
      pid,
      processName,
      title,
      isVisible,
      titleLength,
      hasBounds,
      left,
      top,
      width,
      height
    }
  }

  private classifyWindow(entry: RawWindowEntry, workspaceName: string, containerName: string): WindowInventoryEntry | null {
    const classification = this.detectWindowKind(entry, workspaceName, containerName)
    if (!classification.kind) {
      return null
    }

    return {
      runtimeId: `pid:${entry.pid}#hwnd:${entry.hwnd}`,
      kind: classification.kind,
      pid: entry.pid,
      hwnd: entry.hwnd,
      title: entry.title,
      bounds: {
        left: entry.left,
        top: entry.top,
        width: entry.width,
        height: entry.height
      }
    }
  }

  private detectWindowKind(entry: RawWindowEntry, workspaceName: string, containerName: string): ClassificationResult {
    const lowerTitle = entry.title.toLowerCase()
    const lowerWorkspace = workspaceName.trim().toLowerCase()
    const lowerContainer = containerName.trim().toLowerCase()
    const lowerProcess = entry.processName.toLowerCase()

    const includesWorkspace = lowerWorkspace.length > 0 && lowerTitle.includes(lowerWorkspace)
    const includesContainer = lowerContainer.length > 0 && lowerTitle.includes(lowerContainer)
    const looksLikeDevContainer = lowerTitle.includes('[dev container]')

    const vsCodeProcessToken = this.matchToken(lowerProcess, VSCODE_PROCESS_TOKENS)
    if (vsCodeProcessToken) {
      return { kind: 'vscode', reason: `process:${vsCodeProcessToken}` }
    }

    const terminalProcessToken = this.matchToken(lowerProcess, TERMINAL_PROCESS_TOKENS)
    if (terminalProcessToken) {
      return { kind: 'shell', reason: `process:${terminalProcessToken}` }
    }

    const vsCodeTitleToken = this.matchToken(lowerTitle, VSCODE_TITLE_TOKENS)
    if (vsCodeTitleToken) {
      if (includesWorkspace || includesContainer || looksLikeDevContainer) {
        return { kind: 'vscode', reason: `title:${vsCodeTitleToken}` }
      }

      return { kind: 'vscode', reason: `title:${vsCodeTitleToken}:global` }
    }

    if (lowerTitle.includes('workspace:')) {
      return { kind: 'shell', reason: 'title:workspace' }
    }

    if (lowerTitle.includes('powershell') || lowerTitle.includes('terminal') || lowerTitle.includes('command prompt')) {
      if (includesWorkspace || includesContainer) {
        return { kind: 'shell', reason: 'title:terminal+workspace' }
      }
    }

    if (includesWorkspace || includesContainer) {
      if (lowerTitle.includes('code')) {
        return { kind: 'vscode', reason: 'workspace+title:code' }
      }
      return { kind: 'shell', reason: 'workspace-or-container-fallback' }
    }

    return { kind: null, reason: 'no_match' }
  }

  private matchToken(value: string, tokens: string[]): string | null {
    for (const token of tokens) {
      if (value.includes(token)) {
        return token
      }
    }

    return null
  }

  private parseRawWindowsEnvelope(value: unknown): RawWindowsScriptEnvelope {
    if (Array.isArray(value)) {
      return {
        ok: true,
        count: value.length,
        entries: value
      }
    }

    if (!value || typeof value !== 'object') {
      return {
        ok: false,
        error: 'Unexpected PowerShell output shape.',
        entries: []
      }
    }

    const envelope = value as Record<string, unknown>
    const ok = envelope.ok === true || envelope.ok === 'True'
    const count = Number(envelope.count ?? 0)
    const sessionId = envelope.sessionId === undefined ? undefined : Number(envelope.sessionId)
    const entries = Array.isArray(envelope.entries)
      ? envelope.entries
      : (envelope.entries !== undefined ? [envelope.entries] : [])

    return {
      ok,
      count: Number.isFinite(count) ? count : entries.length,
      entries,
      error: envelope.error ? String(envelope.error) : undefined,
      sessionId: Number.isFinite(sessionId) ? sessionId : undefined,
      strategy: envelope.strategy ? String(envelope.strategy) : undefined,
      languageMode: envelope.languageMode ? String(envelope.languageMode) : undefined,
      openInputDesktopError: envelope.openInputDesktopError === undefined
        ? undefined
        : Number(envelope.openInputDesktopError)
    }
  }

  private parseCloseWindowResults(
    value: unknown,
    fallbackTargets: Array<{ runtimeId: string }>
  ): CloseWindowResult[] {
    const items = Array.isArray(value) ? value : [value]
    const parsed = items.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return null
      }

      const row = item as Record<string, unknown>
      const runtimeId = typeof row.runtimeId === 'string' ? row.runtimeId : null
      const status = row.status === 'closed' || row.status === 'not_found' || row.status === 'failed'
        ? row.status
        : null
      if (!runtimeId || !status) {
        return null
      }

      const reason = row.reason === undefined || row.reason === null ? undefined : String(row.reason)
      const output: CloseWindowResult = { runtimeId, status }
      if (reason !== undefined) {
        output.reason = reason
      }
      return output
    }).filter((item): item is CloseWindowResult => item !== null)

    if (parsed.length > 0) {
      return parsed
    }

    return fallbackTargets.map((target) => ({
      runtimeId: target.runtimeId,
      status: 'failed',
      reason: 'invalid-close-result-shape'
    }))
  }

  private async runPowerShell(script: string): Promise<string> {
    const encodedCommand = Buffer.from(script, 'utf16le').toString('base64')

    return new Promise<string>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodedCommand], {
        windowsHide: true
      })

      let stdout = ''
      let stderr = ''

      child.stdout.on('data', (data) => {
        stdout += data.toString()
      })

      child.stderr.on('data', (data) => {
        stderr += data.toString()
      })

      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) {
          if (stdout.trim().length === 0 && stderr.trim().length > 0) {
            reject(new Error(`PowerShell produced no stdout. Stderr: ${stderr}`))
            return
          }
          resolve(stdout)
        } else {
          reject(new Error(`Command failed with code ${code ?? 'unknown'}: ${stderr || stdout}`))
        }
      })
    })
  }
}
