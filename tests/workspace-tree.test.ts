import { describe, expect, it } from 'vitest'
import type { WorkspaceEntry } from '@shared/ipc'
import {
  DEFAULT_SIDEBAR_WIDTH,
  clampSidebarWidth,
  collectAncestorPaths,
  compactSingleChildDirs,
  filterFlatFiles,
  flattenWorkspaceFiles,
  isPathInsideDir,
  pruneEmptyDirectories
} from '@shared/workspace-tree'

const sampleTree: WorkspaceEntry[] = [
  {
    name: 'src',
    path: '/repo/src',
    isDirectory: true,
    children: [
      {
        name: 'common',
        path: '/repo/src/common',
        isDirectory: true,
        children: [
          {
            name: 'enums',
            path: '/repo/src/common/enums',
            isDirectory: true,
            children: []
          }
        ]
      },
      {
        name: 'core',
        path: '/repo/src/core',
        isDirectory: true,
        children: [
          {
            name: 'skills',
            path: '/repo/src/core/skills',
            isDirectory: true,
            children: [
              {
                name: 'crawl',
                path: '/repo/src/core/skills/crawl',
                isDirectory: true,
                children: [
                  {
                    name: 'SKILL.md',
                    path: '/repo/src/core/skills/crawl/SKILL.md',
                    isDirectory: false
                  }
                ]
              },
              {
                name: 'edit',
                path: '/repo/src/core/skills/edit',
                isDirectory: true,
                children: [
                  {
                    name: 'SKILL.md',
                    path: '/repo/src/core/skills/edit/SKILL.md',
                    isDirectory: false
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  },
  {
    name: 'README.md',
    path: '/repo/README.md',
    isDirectory: false
  }
]

describe('workspace-tree helpers', () => {
  it('prunes empty directories that contain no descendant markdown files', () => {
    const pruned = pruneEmptyDirectories(sampleTree)
    const src = pruned.find((e) => e.name === 'src')
    expect(src?.children?.map((c) => c.name)).toEqual(['core'])
    expect(pruned.some((e) => e.name === 'README.md')).toBe(true)
  })

  it('compacts single-child directory chains after pruning', () => {
    const pruned = pruneEmptyDirectories(sampleTree)
    const compact = compactSingleChildDirs(pruned)
    const chain = compact[0]!
    expect(chain.name).toBe('src / core / skills')
    expect(chain.path).toBe('/repo/src/core/skills')
    expect(chain.mergedPaths).toEqual([
      '/repo/src',
      '/repo/src/core',
      '/repo/src/core/skills'
    ])
    expect(chain.children?.map((c) => c.name)).toEqual(['crawl', 'edit'])
  })

  it('flattens duplicate markdown filenames with POSIX relative paths', () => {
    const flat = flattenWorkspaceFiles(sampleTree, '/repo')
    expect(flat.map((f) => ({ name: f.name, relativeDir: f.relativeDir }))).toEqual([
      { name: 'README.md', relativeDir: '' },
      { name: 'SKILL.md', relativeDir: 'src/core/skills/crawl' },
      { name: 'SKILL.md', relativeDir: 'src/core/skills/edit' }
    ])
  })

  it('filters flattened files with case-insensitive multi-token search', () => {
    const flat = flattenWorkspaceFiles(sampleTree, '/repo')
    expect(filterFlatFiles(flat, 'crawl skill').map((f) => f.relativePath)).toEqual([
      'src/core/skills/crawl/SKILL.md'
    ])
    expect(filterFlatFiles(flat, 'nonexistent')).toEqual([])
    expect(filterFlatFiles(flat, '   ')).toHaveLength(3)
  })

  it('collects ancestor directory paths for the active file', () => {
    const compact = compactSingleChildDirs(pruneEmptyDirectories(sampleTree))
    expect(collectAncestorPaths(compact, '/repo/src/core/skills/edit/SKILL.md')).toEqual([
      '/repo/src/core/skills',
      '/repo/src/core/skills/edit'
    ])
    expect(collectAncestorPaths(compact, '/repo/README.md')).toEqual([])
  })

  it('clamps sidebar width and validates directory containment', () => {
    expect(clampSidebarWidth(120)).toBe(200)
    expect(clampSidebarWidth(600)).toBe(480)
    expect(clampSidebarWidth(320.6)).toBe(321)
    expect(clampSidebarWidth(Number.NaN)).toBe(DEFAULT_SIDEBAR_WIDTH)

    expect(isPathInsideDir('/repo', '/repo/src/core')).toBe(true)
    expect(isPathInsideDir('/repo', '/repo')).toBe(true)
    expect(isPathInsideDir('/repo', '/repo2/file.md')).toBe(false)
  })
})
