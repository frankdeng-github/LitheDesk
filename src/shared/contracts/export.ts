export const EXPORT_IPC_CHANNELS = {
  EXPORT_DETECT_FONTS: 'export:detect-fonts',
  EXPORT_DOCX: 'export:docx',
  EXPORT_PDF: 'export:pdf'
} as const

export type ExportTemplateId = 'official-gb9704' | 'modern-report'

export type ExportFontMode = 'open-source' | 'system-gb9704'

export interface ExportSettings {
  defaultTemplateId: ExportTemplateId
  defaultFontMode: ExportFontMode
  includePageNumbers: boolean
}

export interface DetectedFontsInfo {
  hasGb9704Set: boolean
  matchedGbFonts: string[]
  missingGbFonts: string[]
  openSourceFonts: string[]
  bundledOflFiles: string[]
}

export interface ExportOptions {
  markdown: string
  title?: string
  documentPath?: string | null
  templateId: ExportTemplateId
  fontMode: ExportFontMode
  includePageNumbers: boolean
  suggestedFileName?: string
}

export interface ExportResult {
  ok: boolean
  canceled?: boolean
  outputPath?: string
  format: 'docx' | 'pdf'
  durationMs: number
  bytes?: number
  warning?: string
  error?: string
}

export interface ExportApi {
  detectExportFonts: () => Promise<DetectedFontsInfo>
  exportDocx: (options: ExportOptions) => Promise<ExportResult>
  exportPdf: (options: ExportOptions) => Promise<ExportResult>
}
