import type { EditorFontSelection } from '../editor-fonts'
import type { UpdateSettings } from '../update-policy'
import type { SidebarSettings } from '../workspace-tree'
import type { AiSettings } from './ai'
import type { ExportSettings } from './export'

export const SHELL_IPC_CHANNELS = {
  GET_SETTINGS: 'settings:get',
  UPDATE_SETTINGS: 'settings:update',
  GET_OFFLINE_STATS: 'offline:get-stats',
  REPORT_EDITOR_READY: 'metrics:report-editor-ready',
  GET_METRICS: 'metrics:get',
  MENU_COMMAND: 'menu:command'
} as const

export type MenuCommand =
  | 'new-document'
  | 'open-file'
  | 'open-folder'
  | 'save'
  | 'save-as'
  | 'toggle-sidebar'
  | 'toggle-outline'
  | 'toggle-source-mode'
  | 'toggle-focus-mode'
  | 'toggle-typewriter-mode'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'open-export'
  | 'open-settings'
  | 'check-updates'

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  fontFamily: EditorFontSelection
  fontSize: number
  lineHeight: number
  editorZoom?: number
  offlineLock: boolean
  allowLan: boolean
  autoSaveDebounceMs: number
  lastWorkspacePath: string | null
  recentFiles: string[]
  onboardingCompleted: boolean
  ai: AiSettings
  export: ExportSettings
  update: UpdateSettings
  sidebar: SidebarSettings
}

export interface OfflineGuardStats {
  enabled: boolean
  allowLan: boolean
  blockedCount: number
  allowedCount: number
  lastBlockedUrl: string | null
  lastBlockedAtMs: number | null
}

export interface StartupMetrics {
  appStartMs: number
  windowCreatedMs: number | null
  editorReadyMs: number | null
  coldStartMs: number | null
  rssBytes: number
  lastAtomicSaveMs: number | null
}

export interface ShellApi {
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  getOfflineStats: () => Promise<OfflineGuardStats>
  reportEditorReady: () => Promise<void>
  getMetrics: () => Promise<StartupMetrics>
  onMenuCommand: (callback: (command: MenuCommand) => void) => () => void
}
