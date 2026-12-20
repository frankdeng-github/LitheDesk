import { promises as fs } from 'node:fs'
import path from 'node:path'
import { DEFAULT_EDITOR_FONT_FAMILY, isEditorFontSelection } from '@shared/editor-fonts'
import { DEFAULT_EDITOR_ZOOM, clampEditorZoom } from '@shared/editor-zoom'
import type { AiSettings, AppSettings, ExportSettings, UpdateSettings } from '@shared/ipc'
import { PERFORMANCE_BUDGETS } from '@shared/metrics'
import {
  LEGACY_DEFAULT_MAX_CONTEXT_CHARS,
  MAX_CONTEXT_WINDOW_TOKENS,
  MIN_CONTEXT_WINDOW_TOKENS
} from '@shared/token-budget'
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarWidth,
  type SidebarSettings
} from '@shared/workspace-tree'
import { writeFileAtomic } from './file-service'

export interface WorkspaceMetadata {
  lastOpenedFile: string | null
  updatedAtMs: number
  referencePaths?: string[]
  expandedFolders?: string[]
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'ollama',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  openaiBaseUrl: 'http://127.0.0.1:1234/v1',
  apiKey: '',
  model: '',
  temperature: 0.3,
  maxDocumentContextChars: 196923,
  contextWindowTokens: null
}

function normalizeContextWindowTokens(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value < MIN_CONTEXT_WINDOW_TOKENS) return null
  return Math.min(MAX_CONTEXT_WINDOW_TOKENS, Math.round(value))
}

function migrateLegacyAiContextWindow(rawAi: Partial<AiSettings> | undefined): number | null {
  if (!rawAi) return null
  if (rawAi.contextWindowTokens !== undefined) {
    return normalizeContextWindowTokens(rawAi.contextWindowTokens)
  }
  const legacyChars = rawAi.maxDocumentContextChars
  if (
    typeof legacyChars !== 'number' ||
    !Number.isFinite(legacyChars) ||
    legacyChars <= 0 ||
    legacyChars === LEGACY_DEFAULT_MAX_CONTEXT_CHARS
  ) {
    return null
  }
  return normalizeContextWindowTokens(Math.round(legacyChars * 0.65))
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  defaultTemplateId: 'modern-report',
  defaultFontMode: 'open-source',
  includePageNumbers: true
}

export const DEFAULT_UPDATE_SETTINGS: UpdateSettings = {
  autoCheckOnStartup: true,
  ignoredVersion: null
}

export const DEFAULT_SIDEBAR_SETTINGS: SidebarSettings = {
  width: DEFAULT_SIDEBAR_WIDTH,
  fileViewMode: 'tree',
  showEmptyFolders: false
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  fontFamily: DEFAULT_EDITOR_FONT_FAMILY,
  fontSize: 16,
  lineHeight: 1.75,
  editorZoom: DEFAULT_EDITOR_ZOOM,
  offlineLock: true,
  allowLan: true,
  autoSaveDebounceMs: PERFORMANCE_BUDGETS.autoSaveDebounceMs,
  lastWorkspacePath: null,
  recentFiles: [],
  onboardingCompleted: false,
  ai: { ...DEFAULT_AI_SETTINGS },
  export: { ...DEFAULT_EXPORT_SETTINGS },
  update: { ...DEFAULT_UPDATE_SETTINGS },
  sidebar: { ...DEFAULT_SIDEBAR_SETTINGS }
}

function appStatePath(userDataDir: string): string {
  return path.join(path.resolve(userDataDir), 'app-state.json')
}

function workspaceMetaPath(workspaceDir: string): string {
  return path.join(path.resolve(workspaceDir), '.lithedesk', 'workspace.json')
}

export async function loadAppSettings(userDataDir: string): Promise<AppSettings> {
  try {
    const raw = await fs.readFile(appStatePath(userDataDir), 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      fontFamily: isEditorFontSelection(parsed.fontFamily)
        ? parsed.fontFamily
        : DEFAULT_EDITOR_FONT_FAMILY,
      editorZoom: clampEditorZoom(parsed.editorZoom),
      recentFiles: Array.isArray(parsed.recentFiles)
        ? parsed.recentFiles.filter((p): p is string => typeof p === 'string').slice(0, 20)
        : [],
      ai: {
        ...DEFAULT_AI_SETTINGS,
        ...(parsed.ai && typeof parsed.ai === 'object' ? parsed.ai : {}),
        contextWindowTokens: migrateLegacyAiContextWindow(
          parsed.ai && typeof parsed.ai === 'object' ? parsed.ai : undefined
        )
      },
      export: {
        ...DEFAULT_EXPORT_SETTINGS,
        ...(parsed.export && typeof parsed.export === 'object' ? parsed.export : {})
      },
      update: {
        ...DEFAULT_UPDATE_SETTINGS,
        ...(parsed.update && typeof parsed.update === 'object' ? parsed.update : {})
      },
      sidebar: {
        width: clampSidebarWidth(parsed.sidebar?.width),
        fileViewMode: parsed.sidebar?.fileViewMode === 'flat' ? 'flat' : 'tree',
        showEmptyFolders: Boolean(parsed.sidebar?.showEmptyFolders)
      }
    }
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_AI_SETTINGS },
      export: { ...DEFAULT_EXPORT_SETTINGS },
      update: { ...DEFAULT_UPDATE_SETTINGS },
      sidebar: { ...DEFAULT_SIDEBAR_SETTINGS }
    }
  }
}

export async function saveAppSettings(
  userDataDir: string,
  settings: AppSettings
): Promise<void> {
  await writeFileAtomic(appStatePath(userDataDir), JSON.stringify(settings, null, 2))
}

export async function updateAppSettings(
  userDataDir: string,
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  const current = await loadAppSettings(userDataDir)
  const next: AppSettings = {
    ...current,
    ...patch,
    fontFamily: isEditorFontSelection(patch.fontFamily)
      ? patch.fontFamily
      : isEditorFontSelection(current.fontFamily)
        ? current.fontFamily
        : DEFAULT_EDITOR_FONT_FAMILY,
    editorZoom: clampEditorZoom(patch.editorZoom ?? current.editorZoom),
    ai: {
      ...DEFAULT_AI_SETTINGS,
      ...current.ai,
      ...(patch.ai && typeof patch.ai === 'object' ? patch.ai : {}),
      contextWindowTokens:
        patch.ai && 'contextWindowTokens' in patch.ai
          ? normalizeContextWindowTokens(patch.ai.contextWindowTokens)
          : normalizeContextWindowTokens(current.ai?.contextWindowTokens)
    },
    export: {
      ...DEFAULT_EXPORT_SETTINGS,
      ...current.export,
      ...(patch.export && typeof patch.export === 'object' ? patch.export : {})
    },
    update: {
      ...DEFAULT_UPDATE_SETTINGS,
      ...current.update,
      ...(patch.update && typeof patch.update === 'object' ? patch.update : {})
    },
    sidebar: {
      width: clampSidebarWidth(patch.sidebar?.width ?? current.sidebar?.width),
      fileViewMode:
        (patch.sidebar?.fileViewMode ?? current.sidebar?.fileViewMode) === 'flat'
          ? 'flat'
          : 'tree',
      showEmptyFolders: Boolean(
        patch.sidebar?.showEmptyFolders ?? current.sidebar?.showEmptyFolders
      )
    }
  }
  await saveAppSettings(userDataDir, next)
  return next
}

export async function recordRecentFile(
  userDataDir: string,
  filePath: string
): Promise<AppSettings> {
  const resolved = path.resolve(filePath)
  const current = await loadAppSettings(userDataDir)
  const nextRecent = [resolved, ...current.recentFiles.filter((p) => p !== resolved)].slice(0, 20)
  return updateAppSettings(userDataDir, { recentFiles: nextRecent })
}

export async function loadWorkspaceMetadata(
  workspaceDir: string
): Promise<WorkspaceMetadata | null> {
  try {
    const raw = await fs.readFile(workspaceMetaPath(workspaceDir), 'utf8')
    const parsed = JSON.parse(raw) as Partial<WorkspaceMetadata>
    return {
      lastOpenedFile: typeof parsed.lastOpenedFile === 'string' ? parsed.lastOpenedFile : null,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
      referencePaths: Array.isArray(parsed.referencePaths)
        ? parsed.referencePaths.filter((p): p is string => typeof p === 'string')
        : undefined,
      expandedFolders: Array.isArray(parsed.expandedFolders)
        ? parsed.expandedFolders.filter((p): p is string => typeof p === 'string')
        : undefined
    }
  } catch {
    return null
  }
}

export async function saveWorkspaceMetadata(
  workspaceDir: string,
  meta: WorkspaceMetadata
): Promise<void> {
  await writeFileAtomic(workspaceMetaPath(workspaceDir), JSON.stringify(meta, null, 2))
}

export async function updateWorkspaceMetadata(
  workspaceDir: string,
  patch: Partial<WorkspaceMetadata>
): Promise<WorkspaceMetadata> {
  const existing = await loadWorkspaceMetadata(workspaceDir)
  const next: WorkspaceMetadata = {
    lastOpenedFile:
      patch.lastOpenedFile !== undefined
        ? patch.lastOpenedFile
        : (existing?.lastOpenedFile ?? null),
    updatedAtMs: Date.now(),
    referencePaths:
      patch.referencePaths !== undefined ? patch.referencePaths : existing?.referencePaths,
    expandedFolders:
      patch.expandedFolders !== undefined ? patch.expandedFolders : existing?.expandedFolders
  }
  await saveWorkspaceMetadata(workspaceDir, next)
  return next
}
