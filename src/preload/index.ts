import { contextBridge } from 'electron'
import type { LitheDeskApi } from '@shared/contracts'
import { aiPreloadApi } from './api/ai'
import { documentPreloadApi } from './api/document'
import { editorPreloadApi } from './api/editor'
import { exportPreloadApi } from './api/export'
import { referencesPreloadApi } from './api/references'
import { shellPreloadApi } from './api/shell'
import { updatePreloadApi } from './api/update'
import { workspacePreloadApi } from './api/workspace'

const api: LitheDeskApi = {
  ...workspacePreloadApi,
  ...documentPreloadApi,
  ...editorPreloadApi,
  ...aiPreloadApi,
  ...referencesPreloadApi,
  ...exportPreloadApi,
  ...updatePreloadApi,
  ...shellPreloadApi
}

contextBridge.exposeInMainWorld('litheDesk', api)
