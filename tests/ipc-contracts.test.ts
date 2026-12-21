import { describe, expect, it, vi } from 'vitest'
import {
  AI_IPC_CHANNELS,
  DOCUMENT_IPC_CHANNELS,
  EDITOR_IPC_CHANNELS,
  EXPORT_IPC_CHANNELS,
  IPC_CHANNELS,
  REFERENCES_IPC_CHANNELS,
  SHELL_IPC_CHANNELS,
  UPDATE_IPC_CHANNELS,
  WORKSPACE_IPC_CHANNELS
} from '../src/shared/contracts'

const registeredHandlers = new Map<string, (...args: unknown[]) => unknown>()
const duplicateHandlers: string[] = []

vi.mock('electron', () => ({
  app: {
    getVersion: vi.fn(() => '0.0.0'),
    relaunch: vi.fn(),
    exit: vi.fn(),
    quit: vi.fn()
  },
  dialog: {
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn()
  },
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      if (registeredHandlers.has(channel)) {
        duplicateHandlers.push(channel)
      }
      registeredHandlers.set(channel, handler)
    })
  },
  shell: {
    openExternal: vi.fn(),
    showItemInFolder: vi.fn()
  }
}))

import { registerIpcHandlers, type IpcHandlersContext } from '../src/main/ipc-handlers'

const PUSH_CHANNELS = new Set<string>([
  IPC_CHANNELS.MENU_COMMAND,
  IPC_CHANNELS.AI_STREAM_EVENT,
  IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS
])

describe('IPC contracts and handler registration', () => {
  it('merges all 8 domain channel maps with unique values', () => {
    const domainEntries = [
      ...Object.entries(WORKSPACE_IPC_CHANNELS),
      ...Object.entries(DOCUMENT_IPC_CHANNELS),
      ...Object.entries(EDITOR_IPC_CHANNELS),
      ...Object.entries(AI_IPC_CHANNELS),
      ...Object.entries(REFERENCES_IPC_CHANNELS),
      ...Object.entries(EXPORT_IPC_CHANNELS),
      ...Object.entries(UPDATE_IPC_CHANNELS),
      ...Object.entries(SHELL_IPC_CHANNELS)
    ]

    const allValues = Object.values(IPC_CHANNELS)
    const uniqueValues = new Set(allValues)

    expect(uniqueValues.size).toBe(allValues.length)
    expect(domainEntries.length).toBe(allValues.length)
    expect(new Set(domainEntries.map(([, value]) => value))).toEqual(uniqueValues)
  })

  it('registers every invoke channel exactly once without duplicates', () => {
    registeredHandlers.clear()
    duplicateHandlers.length = 0

    const mockContext: IpcHandlersContext = {
      userDataDir: 'mock-user-data',
      draftsDir: 'mock-drafts',
      docxPreviewCacheDir: 'mock-docx-cache',
      getMainWindow: () => null,
      offlineGuard: {
        setConfig: vi.fn(),
        getStats: vi.fn()
      } as unknown as IpcHandlersContext['offlineGuard'],
      aiService: {
        probeOllama: vi.fn(),
        listModels: vi.fn(),
        testConnection: vi.fn(),
        inspectModelContext: vi.fn(),
        startStream: vi.fn(),
        abortStream: vi.fn()
      } as unknown as IpcHandlersContext['aiService'],
      referenceManager: {
        list: vi.fn(),
        addPaths: vi.fn(),
        toggle: vi.fn(),
        remove: vi.fn(),
        retrieve: vi.fn()
      } as unknown as IpcHandlersContext['referenceManager'],
      updateService: {
        getCurrentVersion: vi.fn(),
        checkForUpdates: vi.fn(),
        downloadAsset: vi.fn(),
        abortDownload: vi.fn(),
        getLastDownloaded: vi.fn(),
        installDownloadedUpdate: vi.fn()
      } as unknown as IpcHandlersContext['updateService'],
      allowedAssetRoots: new Set<string>(),
      metrics: {
        appStartMs: 0,
        windowCreatedMs: null,
        editorReadyMs: null,
        coldStartMs: null,
        rssBytes: 0,
        lastAtomicSaveMs: null
      },
      onEditorReady: vi.fn()
    }

    registerIpcHandlers(mockContext)

    const expectedInvokeChannels = Object.values(IPC_CHANNELS).filter(
      (channel) => !PUSH_CHANNELS.has(channel)
    )

    expect(duplicateHandlers).toEqual([])
    expect(registeredHandlers.size).toBe(expectedInvokeChannels.length)
    expect(new Set(registeredHandlers.keys())).toEqual(new Set(expectedInvokeChannels))
  })
})
