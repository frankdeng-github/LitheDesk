import { ipcRenderer } from 'electron'
import { REFERENCES_IPC_CHANNELS, type ReferencesApi } from '@shared/contracts/references'

export const referencesPreloadApi: ReferencesApi = {
  addReferenceFiles: () => ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_ADD_FILES),
  addReferencePaths: (paths: string[]) =>
    ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_ADD_PATHS, paths),
  listReferences: () => ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_LIST),
  toggleReference: (refId: string, enabled: boolean) =>
    ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_TOGGLE, refId, enabled),
  removeReference: (refId: string) =>
    ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_REMOVE, refId),
  retrieveReferences: (query: string, budgetChars?: number) =>
    ipcRenderer.invoke(REFERENCES_IPC_CHANNELS.REF_RETRIEVE, query, budgetChars)
}
