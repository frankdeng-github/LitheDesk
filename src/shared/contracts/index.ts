import { AI_IPC_CHANNELS, type AiApi } from './ai'
import { DOCUMENT_IPC_CHANNELS, type DocumentApi } from './document'
import { EDITOR_IPC_CHANNELS, type EditorApi } from './editor'
import { EXPORT_IPC_CHANNELS, type ExportApi } from './export'
import { REFERENCES_IPC_CHANNELS, type ReferencesApi } from './references'
import { SHELL_IPC_CHANNELS, type ShellApi } from './shell'
import { UPDATE_IPC_CHANNELS, type UpdateApi } from './update'
import { WORKSPACE_IPC_CHANNELS, type WorkspaceApi } from './workspace'

export * from './workspace'
export * from './document'
export * from './editor'
export * from './ai'
export * from './references'
export * from './export'
export * from './update'
export * from './shell'

export const IPC_CHANNELS = {
  ...WORKSPACE_IPC_CHANNELS,
  ...DOCUMENT_IPC_CHANNELS,
  ...EDITOR_IPC_CHANNELS,
  ...AI_IPC_CHANNELS,
  ...REFERENCES_IPC_CHANNELS,
  ...EXPORT_IPC_CHANNELS,
  ...UPDATE_IPC_CHANNELS,
  ...SHELL_IPC_CHANNELS
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export interface LitheDeskApi
  extends WorkspaceApi,
    DocumentApi,
    EditorApi,
    AiApi,
    ReferencesApi,
    ExportApi,
    UpdateApi,
    ShellApi {}
