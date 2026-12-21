import type { EditorFontSelection, LocalFontInfo } from '../editor-fonts'

export type { EditorFontSelection, LocalFontInfo }

export const EDITOR_IPC_CHANNELS = {
  FONT_LIST_LOCAL: 'font:list-local'
} as const

export interface EditorApi {
  listLocalFonts: () => Promise<LocalFontInfo[]>
  getPathForFile: (file: File) => string
}
