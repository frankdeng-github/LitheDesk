import path from 'node:path'
import { loadAppSettings, updateWorkspaceMetadata } from '../metadata-store'

export function addAssetRoot(roots: Set<string>, dirPath: string | null | undefined): void {
  if (!dirPath) return
  roots.add(path.resolve(dirPath))
}

export async function syncWorkspaceLastOpenedFile(
  userDataDir: string,
  filePath: string
): Promise<void> {
  const settings = await loadAppSettings(userDataDir)
  if (!settings.lastWorkspacePath) return
  const rel = path.relative(path.resolve(settings.lastWorkspacePath), filePath)
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    await updateWorkspaceMetadata(settings.lastWorkspacePath, {
      lastOpenedFile: filePath
    })
  }
}
