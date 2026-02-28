import { useState } from 'react'
import type { JSX } from 'react'
import { Header } from '../components/layout/Header'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { StatusBadge } from '../components/ui/StatusBadge'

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

export function SettingsPage({
  settings,
  onUpdate,
  onRefreshDocker,
  onDetectVscode,
}: SettingsPageProps): JSX.Element {
  const [editingImage, setEditingImage] = useState<string | null>(null)
  const [imageError, setImageError] = useState(false)

  const handleImageChange = (value: string) => {
    setEditingImage(value)
    setImageError(value.trim().length === 0)
  }

  const handleImageBlur = () => {
    if (editingImage !== null && editingImage.trim().length > 0) {
      onUpdate({ defaultBaseImage: editingImage.trim() })
    }
    setEditingImage(null)
    setImageError(false)
  }

  const imageValue = editingImage !== null ? editingImage : settings.defaultBaseImage

  return (
    <>
      <Header title="SETTINGS" subtitle="System configuration and defaults" />
      <div className="p-6 space-y-8">
        <section className="bg-surface border border-border rounded p-6">
          <h3 className="text-white text-sm font-mono font-bold tracking-tight flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-primary text-lg">
              settings_suggest
            </span>
            DOCKER_ENGINE
          </h3>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <StatusBadge status={settings.dockerStatus} />
              <span className="text-slate-400 text-sm font-mono">
                {settings.dockerStatus === 'running'
                  ? 'Docker Desktop is running'
                  : settings.dockerStatus === 'stopped'
                    ? 'Docker Desktop is not running'
                    : 'Docker connection error'}
              </span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={onRefreshDocker}
            >
              Refresh Status
            </Button>
          </div>
        </section>

        <section className="bg-surface border border-border rounded p-6">
          <h3 className="text-white text-sm font-mono font-bold tracking-tight flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-primary text-lg">
              code
            </span>
            VSCODE_CONFIGURATION
          </h3>
          <div className="space-y-4">
            <div className="flex items-end gap-4">
              <div className="flex-1">
                <Input
                  label="VSCode Path"
                  value={settings.vscodePath}
                  placeholder="Auto-detected path..."
                  onChange={(value) => onUpdate({ vscodePath: value })}
                />
              </div>
              <Button
                variant="secondary"
                size="md"
                icon="search"
                onClick={onDetectVscode}
              >
                Auto-Detect
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="vscodeAutoDetect"
                checked={settings.vscodeAutoDetect}
                onChange={(e) => onUpdate({ vscodeAutoDetect: e.target.checked })}
                className="w-4 h-4 rounded border-border bg-elevated accent-primary"
              />
              <label
                htmlFor="vscodeAutoDetect"
                className="text-sm font-mono text-slate-300"
              >
                Automatically detect VSCode path on startup
              </label>
            </div>
          </div>
        </section>

        <section className="bg-surface border border-border rounded p-6">
          <h3 className="text-white text-sm font-mono font-bold tracking-tight flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-primary text-lg">
              tune
            </span>
            DEFAULTS
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Input
              label="Default Base Image"
              value={imageValue}
              placeholder="e.g., node:20-slim"
              error={imageError ? 'Image name cannot be empty' : undefined}
              onChange={handleImageChange}
              onBlur={handleImageBlur}
            />
            <Input
              label="Default Workspace Path"
              value={settings.defaultWorkspacePath}
              placeholder="e.g., C:\\workspaces"
              onChange={(value) => onUpdate({ defaultWorkspacePath: value })}
            />
          </div>
        </section>

        <section className="bg-surface border border-border rounded p-6">
          <h3 className="text-white text-sm font-mono font-bold tracking-tight flex items-center gap-2 mb-4">
            <span className="material-symbols-outlined text-primary text-lg">
              info
            </span>
            SYSTEM_INFO
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm font-mono">
            <div>
              <span className="text-slate-400 text-xs uppercase">Platform</span>
              <p className="text-white mt-1">Windows</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs uppercase">Runtime</span>
              <p className="text-white mt-1">Docker Desktop (WSL2)</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs uppercase">App Version</span>
              <p className="text-white mt-1">1.0.0</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs uppercase">Log Level</span>
              <p className="text-white mt-1">MAXIMUM</p>
            </div>
          </div>
        </section>
      </div>
    </>
  )
}
