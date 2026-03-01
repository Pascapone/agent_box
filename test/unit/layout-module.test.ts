import assert from 'node:assert'
import { describe, test, mock } from 'node:test'
import { LayoutModule } from '../../src/main/backend/services/layout.module'
import type { WorkspaceRecord } from '../../src/main/backend/repositories/types'

describe('LayoutModule Unit Tests', () => {
  test('listPresets migrates legacy layout and returns summaries', async () => {
    const workspace: WorkspaceRecord = {
      id: 'ws-1',
      name: 'WorkspaceOne',
      description: null,
      baseImage: 'ubuntu',
      status: 'running',
      containerName: 'aib-workspace-one',
      volumeName: 'vol-1',
      mcpTools: [],
      ports: [],
      layoutPresetLegacy: JSON.stringify([
        { type: 'shell', bounds: { left: 0, top: 0, width: 800, height: 500 } }
      ]),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastStartedAt: new Date().toISOString()
    }

    const createdPresets: Array<{ name: string; slotsJson: string }> = []

    const repo = {
      getById: mock.fn(() => workspace),
      listLayoutPresets: mock.fn(() => {
        if (createdPresets.length === 0) {
          return []
        }
        return [{
          id: 'preset-1',
          workspaceId: 'ws-1',
          name: createdPresets[0].name,
          slotsJson: createdPresets[0].slotsJson,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }]
      }),
      upsertLayoutPreset: mock.fn((_workspaceId: string, input: { name: string; slotsJson: string }) => {
        createdPresets.push(input)
        return {
          id: 'preset-1',
          workspaceId: 'ws-1',
          name: input.name,
          slotsJson: input.slotsJson,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      }),
      clearLegacyLayout: mock.fn()
    } as any

    const module = new LayoutModule(repo, { getInventory: mock.fn(async () => []), applyBounds: mock.fn(async () => undefined) } as any, {} as any)
    const result = await module.listPresets('ws-1')

    assert.strictEqual(result.ok, true)
    if (result.ok) {
      assert.strictEqual(result.data.length, 1)
      assert.strictEqual(result.data[0].name, 'Migrated Layout')
      assert.strictEqual(result.data[0].slotCount, 1)
    }
    assert.strictEqual(repo.upsertLayoutPreset.mock.calls.length, 1)
    assert.strictEqual(repo.clearLegacyLayout.mock.calls.length, 1)
  })

  test('savePreset persists selected inventory windows as slots', async () => {
    const workspace: WorkspaceRecord = {
      id: 'ws-2',
      name: 'WorkspaceTwo',
      description: null,
      baseImage: 'ubuntu',
      status: 'running',
      containerName: 'aib-workspace-two',
      volumeName: 'vol-2',
      mcpTools: [],
      ports: [],
      layoutPresetLegacy: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastStartedAt: new Date().toISOString()
    }

    const inventory = [
      {
        runtimeId: 'pid:1#hwnd:100',
        kind: 'shell',
        hwnd: '100',
        bounds: { left: 1, top: 2, width: 300, height: 400 },
        title: 'Workspace: WorkspaceTwo'
      }
    ]

    let storedSlotsJson = ''

    const repo = {
      getById: mock.fn(() => workspace),
      listLayoutPresets: mock.fn(() => []),
      upsertLayoutPreset: mock.fn((_workspaceId: string, input: { slotsJson: string; name: string }) => {
        storedSlotsJson = input.slotsJson
        return {
          id: 'preset-a',
          workspaceId: 'ws-2',
          name: input.name,
          slotsJson: input.slotsJson,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      })
    } as any

    const module = new LayoutModule(repo, {
      getInventory: mock.fn(async () => inventory),
      applyBounds: mock.fn(async () => undefined)
    } as any, {} as any)

    const result = await module.savePreset('ws-2', {
      name: 'Daily',
      selectedRuntimeIds: ['pid:1#hwnd:100']
    })

    assert.strictEqual(result.ok, true)
    const slots = JSON.parse(storedSlotsJson)
    assert.strictEqual(Array.isArray(slots), true)
    assert.strictEqual(slots[0].kind, 'shell')
  })

  test('loadPreset starts missing windows and applies bounds', async () => {
    const workspace: WorkspaceRecord = {
      id: 'ws-3',
      name: 'WorkspaceThree',
      description: null,
      baseImage: 'ubuntu',
      status: 'stopped',
      containerName: 'aib-workspace-three',
      volumeName: 'vol-3',
      mcpTools: [],
      ports: [],
      layoutPresetLegacy: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastStartedAt: new Date().toISOString()
    }

    const preset = {
      id: 'preset-3',
      workspaceId: 'ws-3',
      name: 'Dual',
      slotsJson: JSON.stringify([
        { slotId: 'shell-1', kind: 'shell', bounds: { left: 10, top: 20, width: 400, height: 500 } },
        { slotId: 'vscode-1', kind: 'vscode', bounds: { left: 500, top: 20, width: 900, height: 800 } }
      ]),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    const repo = {
      getById: mock.fn(() => workspace),
      listLayoutPresets: mock.fn(() => [preset]),
      getLayoutPreset: mock.fn(() => preset)
    } as any

    let inventoryCall = 0
    const module = new LayoutModule(repo, {
      getInventory: mock.fn(async () => {
        inventoryCall += 1
        if (inventoryCall === 1) {
          return []
        }

        return [
          {
            runtimeId: 'pid:2#hwnd:222',
            kind: 'shell',
            hwnd: '222',
            bounds: { left: 0, top: 0, width: 300, height: 300 },
            title: 'Workspace: WorkspaceThree'
          },
          {
            runtimeId: 'pid:3#hwnd:333',
            kind: 'vscode',
            hwnd: '333',
            bounds: { left: 0, top: 0, width: 300, height: 300 },
            title: 'WorkspaceThree - Visual Studio Code'
          }
        ]
      }),
      applyBounds: mock.fn(async () => undefined)
    } as any, {
      start: mock.fn(async () => undefined),
      connectShell: mock.fn(async () => ({ connected: true })),
      connect: mock.fn(async () => ({ connected: true }))
    } as any)

    const result = await module.loadPreset('ws-3', 'preset-3')
    assert.strictEqual(result.ok, true)
    assert.strictEqual(inventoryCall >= 2, true)
  })
})
