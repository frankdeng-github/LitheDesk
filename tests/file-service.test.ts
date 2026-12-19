import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveSafeAssetPath } from '@main/asset-protocol'
import {
  clearDraft,
  importImageAsset,
  loadDraft,
  saveDraft,
  writeFileAtomic
} from '@main/file-service'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lithedesk-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('file-service', () => {
  it('writes atomically with no leftover temp files and overwrites cleanly', async () => {
    const dir = makeTempDir()
    const target = path.join(dir, 'note.md')

    const d1 = await writeFileAtomic(target, '# 初稿\n\n第一版内容')
    expect(d1).toBeGreaterThanOrEqual(0)
    expect(fs.readFileSync(target, 'utf8')).toBe('# 初稿\n\n第一版内容')

    const d2 = await writeFileAtomic(target, '# 终稿\n\n第二版内容')
    expect(d2).toBeGreaterThanOrEqual(0)
    expect(fs.readFileSync(target, 'utf8')).toBe('# 终稿\n\n第二版内容')

    const entries = fs.readdirSync(dir)
    expect(entries).toEqual(['note.md'])
  })

  it('saves, loads, and clears drafts properly', async () => {
    const draftsDir = makeTempDir()
    const key = 'untitled-1'

    expect(await loadDraft(draftsDir, key)).toBeNull()

    await saveDraft(draftsDir, key, '草稿内容测试')
    const loaded = await loadDraft(draftsDir, key)
    expect(loaded).not.toBeNull()
    expect(loaded?.content).toBe('草稿内容测试')
    expect(typeof loaded?.savedAtMs).toBe('number')

    await clearDraft(draftsDir, key)
    expect(await loadDraft(draftsDir, key)).toBeNull()
  })

  it('preserves optional title for untitled draft recovery', async () => {
    const draftsDir = makeTempDir()
    await saveDraft(draftsDir, '__untitled__', '未命名草稿进度', '工作周报.md')

    const loaded = await loadDraft(draftsDir, '__untitled__')
    expect(loaded).not.toBeNull()
    expect(loaded?.content).toBe('未命名草稿进度')
    expect(loaded?.title).toBe('工作周报.md')
    expect(typeof loaded?.savedAtMs).toBe('number')

    await clearDraft(draftsDir, '__untitled__')
    expect(await loadDraft(draftsDir, '__untitled__')).toBeNull()
  })

  it('archives imported images into assets/<doc-slug>/ and returns a relative POSIX path', async () => {
    const dir = makeTempDir()
    const docPath = path.join(dir, '季度报告.md')
    fs.writeFileSync(docPath, '# 季度报告\n', 'utf8')

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const result = await importImageAsset(docPath, pngHeader, '封面图 01.png')

    expect(path.isAbsolute(result.relativePath)).toBe(false)
    expect(result.relativePath.startsWith('assets/季度报告/')).toBe(true)
    expect(result.relativePath.endsWith('.png')).toBe(true)
    expect(fs.existsSync(result.absolutePath)).toBe(true)
    expect(fs.readFileSync(result.absolutePath).equals(pngHeader)).toBe(true)
  })
})

describe('resolveSafeAssetPath', () => {
  it('allows valid image files inside allowed roots and blocks traversal or bad extensions', () => {
    const root = makeTempDir()
    const validPath = path.join(root, 'assets', 'doc', 'cover.png')

    const ok = resolveSafeAssetPath(validPath, [root])
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.filePath).toBe(path.resolve(validPath))
      expect(ok.mimeType).toBe('image/png')
    }

    const traversal = resolveSafeAssetPath(path.join(root, 'assets', '..', '..', 'etc', 'passwd.png'), [root])
    expect(traversal.ok).toBe(false)

    const outside = resolveSafeAssetPath(path.join(os.tmpdir(), 'outside.png'), [root])
    expect(outside.ok).toBe(false)

    const badExt = resolveSafeAssetPath(path.join(root, 'assets', 'script.js'), [root])
    expect(badExt.ok).toBe(false)
  })
})
