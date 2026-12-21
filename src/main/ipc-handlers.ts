import type { BrowserWindow } from 'electron'
import type { StartupMetrics } from '@shared/contracts'
import type { AiService } from './ai-service'
import { registerAiIpcHandlers } from './ipc/ai'
import { registerDocumentIpcHandlers } from './ipc/document'
import { registerEditorIpcHandlers } from './ipc/editor'
import { registerExportIpcHandlers } from './ipc/export'
import { registerReferencesIpcHandlers } from './ipc/references'
import { registerShellIpcHandlers } from './ipc/shell'
import { registerUpdateIpcHandlers } from './ipc/update'
import { registerWorkspaceIpcHandlers } from './ipc/workspace'
import type { OfflineGuardController } from './offline-guard'
import type { ReferenceManager } from './reference-service'
import type { UpdateService } from './update-service'

export interface IpcHandlersContext {
  userDataDir: string
  draftsDir: string
  docxPreviewCacheDir: string
  bundledFontsDir?: string
  getMainWindow: () => BrowserWindow | null
  offlineGuard: OfflineGuardController
  aiService: AiService
  referenceManager: ReferenceManager
  updateService: UpdateService
  allowedAssetRoots: Set<string>
  metrics: StartupMetrics
  onEditorReady: () => void
}

export function registerIpcHandlers(ctx: IpcHandlersContext): void {
  registerWorkspaceIpcHandlers(ctx)
  registerDocumentIpcHandlers(ctx)
  registerEditorIpcHandlers()
  registerAiIpcHandlers(ctx)
  registerReferencesIpcHandlers(ctx)
  registerExportIpcHandlers(ctx)
  registerUpdateIpcHandlers(ctx)
  registerShellIpcHandlers(ctx)
}
