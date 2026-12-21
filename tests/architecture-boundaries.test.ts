import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC_ROOT = path.join(ROOT, 'src')

const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g
const ANY_RE = /(?::\s*any\b|\bas\s+any\b)/g
const HARDCODED_TMP_RE = /['"]\/tmp\//

const HUB_LIMITS: Record<string, number> = {
  'src/renderer/src/App.tsx': 260,
  'src/main/ipc-handlers.ts': 70,
  'src/shared/ipc.ts': 80,
  'src/preload/index.ts': 60,
}

function listTsFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      results.push(...listTsFiles(full))
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      results.push(full)
    }
  }
  return results.sort()
}

function extractImports(content: string): string[] {
  const specs: string[] = []
  for (const match of content.matchAll(IMPORT_RE)) {
    const spec = match[1] ?? match[2]
    if (spec) specs.push(spec)
  }
  return specs
}

function isForbiddenSpec(spec: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) =>
    prefix.endsWith('/') || prefix.endsWith(':')
      ? spec.startsWith(prefix)
      : spec === prefix || spec.startsWith(`${prefix}/`),
  )
}

function toRel(fullPath: string): string {
  return path.relative(ROOT, fullPath).split(path.sep).join('/')
}

describe('architecture boundaries', () => {
  const tsFiles = listTsFiles(SRC_ROOT)

  it('forbids cross-feature imports inside src/renderer/src/features', () => {
    const violations: string[] = []
    for (const file of tsFiles) {
      const rel = toRel(file)
      if (!rel.startsWith('src/renderer/src/features/')) continue
      const currentFeature = rel.split('/')[4]
      if (!currentFeature) continue
      const content = readFileSync(file, 'utf8')
      for (const spec of extractImports(content)) {
        if (spec.startsWith('@renderer/features/')) {
          const targetFeature = spec.split('/')[2]
          if (targetFeature && targetFeature !== currentFeature) {
            violations.push(`${rel}: ${spec}`)
          }
        } else if (spec.startsWith('.')) {
          const resolvedRel = toRel(path.resolve(path.dirname(file), spec))
          if (resolvedRel.startsWith('src/renderer/src/features/')) {
            const targetFeature = resolvedRel.split('/')[4]
            if (targetFeature && targetFeature !== currentFeature) {
              violations.push(`${rel}: ${spec} -> ${resolvedRel}`)
            }
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces strict layer isolation for renderer, shared, and preload', () => {
    const violations: string[] = []
    for (const file of tsFiles) {
      const rel = toRel(file)
      const content = readFileSync(file, 'utf8')
      const specs = extractImports(content)
      if (rel.startsWith('src/renderer/')) {
        for (const spec of specs) {
          if (isForbiddenSpec(spec, ['@main/', 'src/main/', 'electron', 'node:'])) {
            violations.push(`${rel}: ${spec}`)
          } else if (spec.startsWith('.')) {
            const resolvedRel = toRel(path.resolve(path.dirname(file), spec))
            if (resolvedRel.startsWith('src/main/')) {
              violations.push(`${rel}: ${spec} -> ${resolvedRel}`)
            }
          }
        }
      } else if (rel.startsWith('src/shared/')) {
        for (const spec of specs) {
          if (isForbiddenSpec(spec, ['@main/', '@renderer/', 'electron', 'react', 'node:'])) {
            violations.push(`${rel}: ${spec}`)
          }
        }
      } else if (rel.startsWith('src/preload/')) {
        for (const spec of specs) {
          if (isForbiddenSpec(spec, ['@main/', '@renderer/', 'react'])) {
            violations.push(`${rel}: ${spec}`)
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('has zero : any / as any usages in src', () => {
    const violations: string[] = []
    for (const file of tsFiles) {
      const rel = toRel(file)
      const matches = readFileSync(file, 'utf8').match(ANY_RE)
      if (matches && matches.length > 0) {
        violations.push(`${rel}: ${matches.length}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('has zero hardcoded tmp paths in src', () => {
    const violations: string[] = []
    for (const file of tsFiles) {
      const rel = toRel(file)
      if (HARDCODED_TMP_RE.test(readFileSync(file, 'utf8'))) {
        violations.push(rel)
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces hub file line ceilings', () => {
    const violations: string[] = []
    for (const [rel, maxLines] of Object.entries(HUB_LIMITS)) {
      const full = path.join(ROOT, rel)
      if (!existsSync(full)) continue
      const lines = readFileSync(full, 'utf8').split(/\r?\n/).length
      if (lines > maxLines) {
        violations.push(`${rel}: ${lines} > ${maxLines}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids resurrected legacy monolith editor.css', () => {
    expect(existsSync(path.join(ROOT, 'src/renderer/src/styles/editor.css'))).toBe(false)
  })
})
