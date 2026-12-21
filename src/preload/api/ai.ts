import { ipcRenderer } from 'electron'
import {
  AI_IPC_CHANNELS,
  type AiApi,
  type AiSettings,
  type AiStreamEvent,
  type AiStreamStartRequest
} from '@shared/contracts/ai'

export const aiPreloadApi: AiApi = {
  probeOllama: (baseUrl?: string) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_PROBE_OLLAMA, baseUrl),
  listAiModels: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_LIST_MODELS, overrideSettings),
  testAiConnection: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_TEST_CONNECTION, overrideSettings),
  inspectAiModelContext: (overrideSettings?: Partial<AiSettings>) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_INSPECT_MODEL, overrideSettings),
  startAiStream: (request: AiStreamStartRequest) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_STREAM_START, request),
  abortAiStream: (requestId: string) =>
    ipcRenderer.invoke(AI_IPC_CHANNELS.AI_STREAM_ABORT, requestId),
  onAiStreamEvent: (callback: (event: AiStreamEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AiStreamEvent) => {
      callback(payload)
    }
    ipcRenderer.on(AI_IPC_CHANNELS.AI_STREAM_EVENT, listener)
    return () => {
      ipcRenderer.removeListener(AI_IPC_CHANNELS.AI_STREAM_EVENT, listener)
    }
  }
}
