import { ipcRenderer } from 'electron'
import {
  EXPORT_IPC_CHANNELS,
  type ExportApi,
  type ExportOptions
} from '@shared/contracts/export'

export const exportPreloadApi: ExportApi = {
  detectExportFonts: () => ipcRenderer.invoke(EXPORT_IPC_CHANNELS.EXPORT_DETECT_FONTS),
  exportDocx: (options: ExportOptions) =>
    ipcRenderer.invoke(EXPORT_IPC_CHANNELS.EXPORT_DOCX, options),
  exportPdf: (options: ExportOptions) =>
    ipcRenderer.invoke(EXPORT_IPC_CHANNELS.EXPORT_PDF, options)
}
