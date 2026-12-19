import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LEGACY_LICENSE_OVERRIDES = {
  // legacy "license": "BSD" string, verified verbatim BSD-2-Clause in LICENSE file
  'duck@0.1.12': 'BSD-2-Clause'
}

const ALLOWED_LICENSES = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
  'Zlib',
  'MIT-0',
  'SIL-OFL-1.1',
  'OFL-1.1',
  'PSF-2.0',
  'WTFPL',
  'CC-BY-4.0'
])

const FORBIDDEN_PATTERNS = [
  /\bAGPL\b/i,
  /\bGPL\b/i,
  /\bLGPL\b/i,
  /\bMPL\b/i,
  /\bSSPL\b/i,
  /\bUNLICENSED\b/i,
  /\bPROPRIETARY\b/i
]

function stripOuterParens(expr) {
  let s = expr.trim()
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0
    let wrapsWhole = true
    for (let i = 0; i < s.length; i++) {
      const ch = s[i]
      if (ch === '(') depth++
      else if (ch === ')') depth--
      if (depth === 0 && i < s.length - 1) {
        wrapsWhole = false
        break
      }
    }
    if (!wrapsWhole) break
    s = s.slice(1, -1).trim()
  }
  return s
}

function splitTopLevel(expr, keyword) {
  const parts = []
  let depth = 0
  let start = 0
  const re = new RegExp(`\\s+${keyword}\\s+`, 'gi')
  let match
  while ((match = re.exec(expr)) !== null) {
    const idx = match.index
    // compute depth at idx
    depth = 0
    for (let i = 0; i < idx; i++) {
      if (expr[i] === '(') depth++
      else if (expr[i] === ')') depth--
    }
    if (depth === 0) {
      parts.push(expr.slice(start, idx).trim())
      start = idx + match[0].length
    }
  }
  parts.push(expr.slice(start).trim())
  return parts
}

/**
 * Evaluates an SPDX license expression against LitheDesk's permissive allowlist.
 * Returns { allowed: boolean, reason: string }.
 */
export function evaluateSpdxExpression(expr) {
  if (typeof expr !== 'string' || !expr.trim()) {
    return { allowed: false, reason: 'missing license expression' }
  }

  const normalized = stripOuterParens(expr)
  if (!normalized) {
    return { allowed: false, reason: 'empty license expression' }
  }

  const orParts = splitTopLevel(normalized, 'OR')
  if (orParts.length > 1) {
    const results = orParts.map((part) => evaluateSpdxExpression(part))
    if (results.some((r) => r.allowed)) {
      return { allowed: true, reason: 'permissive OR branch' }
    }
    return {
      allowed: false,
      reason: `no permissive OR branch in "${expr}"`
    }
  }

  const andParts = splitTopLevel(normalized, 'AND')
  if (andParts.length > 1) {
    const results = andParts.map((part) => evaluateSpdxExpression(part))
    const denied = results.find((r) => !r.allowed)
    if (denied) {
      return {
        allowed: false,
        reason: `disallowed AND branch in "${expr}": ${denied.reason}`
      }
    }
    return { allowed: true, reason: 'all AND branches permissive' }
  }

  // Handle "WITH" exceptions by checking the base identifier
  const baseId = normalized.split(/\s+WITH\s+/i)[0]?.trim() ?? normalized

  if (ALLOWED_LICENSES.has(baseId)) {
    return { allowed: true, reason: `allowed (${baseId})` }
  }

  for (const pat of FORBIDDEN_PATTERNS) {
    if (pat.test(baseId)) {
      return { allowed: false, reason: `forbidden license (${baseId})` }
    }
  }

  return { allowed: false, reason: `unrecognized/non-allowlisted license (${baseId})` }
}

function readPackageLicense(pkgJson) {
  if (typeof pkgJson.license === 'string') {
    return pkgJson.license
  }
  if (pkgJson.license && typeof pkgJson.license === 'object' && typeof pkgJson.license.type === 'string') {
    return pkgJson.license.type
  }
  if (Array.isArray(pkgJson.licenses) && pkgJson.licenses.length > 0) {
    const types = pkgJson.licenses
      .map((l) => (typeof l === 'string' ? l : l?.type))
      .filter((t) => typeof t === 'string' && t.trim())
    if (types.length > 0) {
      return types.join(' OR ')
    }
  }
  return ''
}

function collectPackageJsonPaths(nodeModulesDir) {
  const realDirs = new Set()
  if (!fs.existsSync(nodeModulesDir)) {
    return []
  }

  const pnpmDir = path.join(nodeModulesDir, '.pnpm')
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const innerNm = path.join(pnpmDir, entry.name, 'node_modules')
      if (!fs.existsSync(innerNm)) continue
      for (const pkg of fs.readdirSync(innerNm, { withFileTypes: true })) {
        if (pkg.name.startsWith('.')) continue
        const full = path.join(innerNm, pkg.name)
        if (pkg.name.startsWith('@')) {
          if (!pkg.isDirectory()) continue
          for (const scoped of fs.readdirSync(full, { withFileTypes: true })) {
            if (scoped.name.startsWith('.')) continue
            const scopedPath = path.join(full, scoped.name)
            try {
              const real = fs.realpathSync(scopedPath)
              if (fs.existsSync(path.join(real, 'package.json'))) {
                realDirs.add(real)
              }
            } catch {
              // ignore broken symlink
            }
          }
        } else {
          try {
            const real = fs.realpathSync(full)
            if (fs.existsSync(path.join(real, 'package.json'))) {
              realDirs.add(real)
            }
          } catch {
            // ignore broken symlink
          }
        }
      }
    }
  } else {
    // Fallback for non-pnpm node_modules layouts
    for (const pkg of fs.readdirSync(nodeModulesDir, { withFileTypes: true })) {
      if (pkg.name.startsWith('.')) continue
      const full = path.join(nodeModulesDir, pkg.name)
      if (pkg.name.startsWith('@') && pkg.isDirectory()) {
        for (const scoped of fs.readdirSync(full, { withFileTypes: true })) {
          const scopedPath = path.join(full, scoped.name)
          try {
            const real = fs.realpathSync(scopedPath)
            if (fs.existsSync(path.join(real, 'package.json'))) {
              realDirs.add(real)
            }
          } catch {
            // ignore broken symlink
          }
        }
      } else {
        try {
          const real = fs.realpathSync(full)
          if (fs.existsSync(path.join(real, 'package.json'))) {
            realDirs.add(real)
          }
        } catch {
          // ignore broken symlink
        }
      }
    }
  }

  return Array.from(realDirs).sort()
}

/**
 * Scans node_modules under rootDir, deduplicating real package directories in .pnpm.
 * Returns { total: number, violations: Array<{ name, version, license, reason, dir }> }.
 */
export function scanNodeModulesLicenses(rootDir) {
  const nodeModulesDir = path.join(rootDir, 'node_modules')
  const pkgDirs = collectPackageJsonPaths(nodeModulesDir)
  const seenPackages = new Set()
  const violations = []
  let total = 0

  for (const dir of pkgDirs) {
    const pkgJsonPath = path.join(dir, 'package.json')
    let pkgJson
    try {
      pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'))
    } catch {
      continue
    }
    const name = pkgJson.name ?? path.basename(dir)
    const version = pkgJson.version ?? '0.0.0'
    const key = `${name}@${version}`
    if (seenPackages.has(key)) continue
    seenPackages.add(key)
    total++

    const license = LEGACY_LICENSE_OVERRIDES[key] ?? readPackageLicense(pkgJson)
    const evaluation = evaluateSpdxExpression(license)
    if (!evaluation.allowed) {
      violations.push({
        name,
        version,
        license: license || '(missing)',
        reason: evaluation.reason,
        dir
      })
    }
  }

  return { total, violations }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const rootDir = process.cwd()
  const result = scanNodeModulesLicenses(rootDir)
  if (result.violations.length > 0) {
    console.error(`License audit FAILED: ${result.violations.length} violation(s) out of ${result.total} packages.`)
    for (const v of result.violations) {
      console.error(`  - ${v.name}@${v.version}: ${v.license} (${v.reason})`)
    }
    process.exit(1)
  }
  console.log(`License audit PASSED: ${result.total} package(s) scanned, 0 violations.`)
}
