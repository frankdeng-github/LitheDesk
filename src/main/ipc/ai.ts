import { ipcMain } from 'electron'
import {
  AI_IPC_CHANNELS,
  type AiSettings,
  type AiStreamStartRequest
} from '@shared/contracts/ai'
import type { IpcHandlersContext } from '../ipc-handlers'
import { loadAppSettings } from '../metadata-store'

type AiIpcContext = Pick<
  IpcHandlersContext,
  'userDataDir' | 'getMainWindow' | 'aiService'
>

export function registerAiIpcHandlers(ctx: AiIpcContext): void {
  const { userDataDir, getMainWindow, aiService } = ctx

  ipcMain.handle(AI_IPC_CHANNELS.AI_PROBE_OLLAMA, async (_event, baseUrl?: string) => {
    const settings = await loadAppSettings(userDataDir)
    const target = baseUrl?.trim() || settings.ai.ollamaBaseUrl
    return aiService.probeOllama(target)
  })

  ipcMain.handle(
    AI_IPC_CHANNELS.AI_LIST_MODELS,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.listModels(merged)
    }
  )

  ipcMain.handle(
    AI_IPC_CHANNELS.AI_TEST_CONNECTION,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.testConnection(merged)
    }
  )

  ipcMain.handle(
    AI_IPC_CHANNELS.AI_INSPECT_MODEL,
    async (_event, overrideSettings?: Partial<AiSettings>) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(overrideSettings ?? {})
      }
      return aiService.inspectModelContext(merged)
    }
  )

  ipcMain.handle(
    AI_IPC_CHANNELS.AI_STREAM_START,
    async (_event, request: AiStreamStartRequest) => {
      const settings = await loadAppSettings(userDataDir)
      const merged: AiSettings = {
        ...settings.ai,
        ...(request.overrideSettings ?? {})
      }
      void aiService.startStream(request, merged, (event) => {
        const win = getMainWindow()
        if (win && !win.isDestroyed()) {
          win.webContents.send(AI_IPC_CHANNELS.AI_STREAM_EVENT, event)
        }
      })
    }
  )

  ipcMain.handle(AI_IPC_CHANNELS.AI_STREAM_ABORT, (_event, requestId: string) => {
    aiService.abortStream(requestId)
  })
}
