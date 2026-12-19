import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AppSettings } from '@shared/ipc'
import { PERFORMANCE_BUDGETS } from '@shared/metrics'
import { writeFileAtomic } from './file-service'

export interface WorkspaceMetadata {
  lastOpenedFile: string | null
  updatedAtMs: number
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  fontSize: 16,
  lineHeight: 1.75,
  offlineLock: true,
  allowLan: true,
  autoSaveDebounceMs: PERFORMANCE_BUDGETS.autoSaveDebounceMs,
  lastWorkspacePath: null,
  recentFiles: []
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
      recentFiles: Array.isArray(parsed.recentFiles)
        ? parsed.recentFiles.filter((p): p is string => typeof p === 'string').slice(0, 20)
        : []
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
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
    ...patch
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
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now()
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
