import type { WorkspaceEntry } from './ipc'

export const DEFAULT_SIDEBAR_WIDTH = 268
export const MIN_SIDEBAR_WIDTH = 200
export const MAX_SIDEBAR_WIDTH = 480

export type SidebarFileViewMode = 'tree' | 'flat'

export interface SidebarSettings {
  width: number
  fileViewMode: SidebarFileViewMode
  showEmptyFolders: boolean
}

export interface CompactTreeNode {
  name: string
  path: string
  isDirectory: boolean
  mergedPaths: string[]
  children?: CompactTreeNode[]
}

export interface FlatWorkspaceFile {
  name: string
  path: string
  relativeDir: string
  relativePath: string
}

export function clampSidebarWidth(width: unknown): number {
  if (typeof width !== 'number' || !Number.isFinite(width)) {
    return DEFAULT_SIDEBAR_WIDTH
  }
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)))
}

function normalizePosixPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '')
}

export function isPathInsideDir(rootDir: string, targetPath: string): boolean {
  const normRoot = normalizePosixPath(rootDir)
  const normTarget = normalizePosixPath(targetPath)
  if (!normRoot || !normTarget) return false
  if (normTarget === normRoot) return true
  return normTarget.startsWith(`${normRoot}/`)
}

export function pruneEmptyDirectories(entries: readonly WorkspaceEntry[]): WorkspaceEntry[] {
  const result: WorkspaceEntry[] = []
  for (const entry of entries) {
    if (!entry.isDirectory) {
      result.push(entry)
      continue
    }
    const children = pruneEmptyDirectories(entry.children ?? [])
    if (children.length > 0) {
      result.push({
        ...entry,
        children
      })
    }
  }
  return result
}

export function compactSingleChildDirs(entries: readonly WorkspaceEntry[]): CompactTreeNode[] {
  return entries.map((entry) => {
    if (!entry.isDirectory) {
      return {
        name: entry.name,
        path: entry.path,
        isDirectory: false,
        mergedPaths: []
      }
    }

    let current = entry
    const names = [current.name]
    const mergedPaths = [current.path]

    while (
      current.isDirectory &&
      Array.isArray(current.children) &&
      current.children.length === 1 &&
      current.children[0]!.isDirectory
    ) {
      current = current.children[0]!
      names.push(current.name)
      mergedPaths.push(current.path)
    }

    return {
      name: names.join(' / '),
      path: current.path,
      isDirectory: true,
      mergedPaths,
      children: compactSingleChildDirs(current.children ?? [])
    }
  })
}

export function flattenWorkspaceFiles(
  entries: readonly WorkspaceEntry[],
  rootPath: string | null
): FlatWorkspaceFile[] {
  const normRoot = rootPath ? normalizePosixPath(rootPath) : null
  const files: FlatWorkspaceFile[] = []

  const walk = (nodes: readonly WorkspaceEntry[]) => {
    for (const node of nodes) {
      if (node.isDirectory) {
        if (node.children) walk(node.children)
        continue
      }
      const normFile = normalizePosixPath(node.path)
      let relativePath = node.name
      if (normRoot && normFile.startsWith(`${normRoot}/`)) {
        relativePath = normFile.slice(normRoot.length + 1)
      }
      const slashIdx = relativePath.lastIndexOf('/')
      const relativeDir = slashIdx >= 0 ? relativePath.slice(0, slashIdx) : ''
      files.push({
        name: node.name,
        path: node.path,
        relativeDir,
        relativePath
      })
    }
  }

  walk(entries)
  files.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'zh-Hans-CN', {
      numeric: true,
      sensitivity: 'base'
    })
    if (byName !== 0) return byName
    return a.relativeDir.localeCompare(b.relativeDir, 'zh-Hans-CN', {
      numeric: true,
      sensitivity: 'base'
    })
  })
  return files
}

export function filterFlatFiles(
  files: readonly FlatWorkspaceFile[],
  query: string
): FlatWorkspaceFile[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
  if (tokens.length === 0) return [...files]

  return files.filter((file) => {
    const haystack = `${file.name} ${file.relativePath}`.toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}

export function collectAncestorPaths(
  nodes: readonly CompactTreeNode[],
  targetFilePath: string | null
): string[] {
  if (!targetFilePath) return []
  const normTarget = normalizePosixPath(targetFilePath)
  const ancestors: string[] = []

  const walk = (list: readonly CompactTreeNode[]): boolean => {
    for (const node of list) {
      if (!node.isDirectory) {
        if (normalizePosixPath(node.path) === normTarget) {
          return true
        }
        continue
      }
      if (node.children && walk(node.children)) {
        ancestors.push(node.path)
        return true
      }
    }
    return false
  }

  walk(nodes)
  return ancestors.reverse()
}
