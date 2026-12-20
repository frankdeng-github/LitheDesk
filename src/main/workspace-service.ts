import { promises as fs } from 'node:fs'
import path from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import type { DocumentPayload, WorkspaceEntry } from '@shared/ipc'
import { writeFileAtomic } from './file-service'

const EXCLUDED_DIRS = new Set(['.git', '.jj', 'node_modules', '.lithedesk', 'assets'])

function compareNames(a: WorkspaceEntry, b: WorkspaceEntry): number {
  if (a.isDirectory !== b.isDirectory) {
    return a.isDirectory ? -1 : 1
  }
  return a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' })
}

export async function scanWorkspaceTree(rootDir: string): Promise<WorkspaceEntry[]> {
  const resolvedRoot = path.resolve(rootDir)

  async function walk(currentDir: string): Promise<WorkspaceEntry[]> {
    let entries
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true })
    } catch {
      return []
    }

    const result: WorkspaceEntry[] = []
    for (const dirent of entries) {
      const name = dirent.name
      if (name.startsWith('.') || EXCLUDED_DIRS.has(name)) {
        continue
      }
      const fullPath = path.join(currentDir, name)
      if (dirent.isDirectory()) {
        const children = await walk(fullPath)
        result.push({
          name,
          path: fullPath,
          isDirectory: true,
          children
        })
      } else if (
        dirent.isFile() &&
        !name.startsWith('~$') &&
        (name.toLowerCase().endsWith('.md') || name.toLowerCase().endsWith('.docx'))
      ) {
        result.push({
          name,
          path: fullPath,
          isDirectory: false
        })
      }
    }

    result.sort(compareNames)
    return result
  }

  return walk(resolvedRoot)
}

function assertInsideRoot(rootDir: string, targetPath: string): void {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(targetPath)
  const rel = path.relative(resolvedRoot, resolvedTarget)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Path traversal detected: target is outside workspace root')
  }
}

export async function createDocument(
  rootDir: string,
  relativePath: string,
  initialContent = ''
): Promise<DocumentPayload> {
  const trimmed = relativePath.trim()
  if (!trimmed) {
    throw new Error('Document name cannot be empty')
  }
  const withExt = trimmed.toLowerCase().endsWith('.md') ? trimmed : `${trimmed}.md`
  const resolvedRoot = path.resolve(rootDir)
  const targetPath = path.resolve(resolvedRoot, withExt)
  assertInsideRoot(resolvedRoot, targetPath)

  try {
    await fs.access(targetPath)
    throw new Error(`Document already exists: ${withExt}`)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      throw err
    }
  }

  await writeFileAtomic(targetPath, initialContent)
  const stat = await fs.stat(targetPath)
  return {
    path: targetPath,
    name: path.basename(targetPath),
    content: initialContent,
    mtimeMs: stat.mtimeMs,
    hasDraft: false
  }
}

export async function renameDocument(oldPath: string, newName: string): Promise<string> {
  const trimmed = newName.trim()
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed === '..' || trimmed === '.') {
    throw new Error('Invalid document name')
  }
  const withExt = trimmed.toLowerCase().endsWith('.md') ? trimmed : `${trimmed}.md`
  const resolvedOld = path.resolve(oldPath)
  const dir = path.dirname(resolvedOld)
  const targetPath = path.resolve(dir, withExt)
  assertInsideRoot(dir, targetPath)

  if (targetPath === resolvedOld) {
    return resolvedOld
  }

  try {
    await fs.access(targetPath)
    throw new Error(`Target already exists: ${withExt}`)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      throw err
    }
  }

  await fs.rename(resolvedOld, targetPath)
  return targetPath
}

export async function openFolderDialog(win: BrowserWindow | null): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: '选择工作文件夹',
    properties: ['openDirectory']
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  return result.filePaths[0] ?? null
}

export async function openMarkdownFileDialog(win: BrowserWindow | null): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: '打开文档',
    properties: ['openFile'],
    filters: [
      { name: '支持的文档 (.md / .docx / .txt)', extensions: ['md', 'markdown', 'docx', 'txt'] },
      { name: 'Markdown 文档', extensions: ['md', 'markdown', 'txt'] },
      { name: 'Word 文档 (.docx)', extensions: ['docx'] }
    ]
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  return result.filePaths[0] ?? null
}

export async function saveMarkdownFileDialog(
  win: BrowserWindow | null,
  suggestedName?: string
): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    title: '保存文档',
    defaultPath: suggestedName || '未命名文档.md',
    filters: [{ name: 'Markdown 文档', extensions: ['md'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) {
    return null
  }
  return result.filePath
}

export async function openImageFileDialog(win: BrowserWindow | null): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: '选择图片',
    properties: ['openFile'],
    filters: [
      {
        name: '图片文件',
        extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']
      }
    ]
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  return result.filePaths[0] ?? null
}
