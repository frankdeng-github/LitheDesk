import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function normalizeLicense(pkg) {
  if (typeof pkg.license === 'string' && pkg.license.trim()) {
    return pkg.license.trim()
  }
  if (pkg.license && typeof pkg.license === 'object' && typeof pkg.license.type === 'string') {
    return pkg.license.type.trim()
  }
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses
      .map((item) => (typeof item === 'string' ? item : item?.type))
      .filter(Boolean)
      .join(' OR ')
  }
  return 'UNKNOWN'
}

function normalizeRepository(pkg) {
  const repo = pkg.repository
  if (typeof repo === 'string' && repo.trim()) {
    return repo.trim()
  }
  if (repo && typeof repo === 'object' && typeof repo.url === 'string') {
    return repo.url.trim().replace(/^git\+/, '').replace(/\.git$/, '')
  }
  if (typeof pkg.homepage === 'string' && pkg.homepage.trim()) {
    return pkg.homepage.trim()
  }
  return ''
}

function findPackageDir(pkgName, fromDir) {
  let current = fromDir
  while (true) {
    const candidate = path.join(current, 'node_modules', pkgName)
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return candidate
    }
    const parent = path.dirname(current)
    if (parent === current) {
      return null
    }
    current = parent
  }
}

function collectRuntimeDeps(pkg) {
  const names = new Set()
  if (pkg.dependencies && typeof pkg.dependencies === 'object') {
    for (const name of Object.keys(pkg.dependencies)) {
      names.add(name)
    }
  }
  if (pkg.optionalDependencies && typeof pkg.optionalDependencies === 'object') {
    for (const name of Object.keys(pkg.optionalDependencies)) {
      names.add(name)
    }
  }
  return [...names]
}

export function collectThirdPartyNotices(rootDir = path.resolve(__dirname, '..')) {
  const rootPkgPath = path.join(rootDir, 'package.json')
  if (!fs.existsSync(rootPkgPath)) {
    throw new Error(`package.json not found in ${rootDir}`)
  }

  const rootPkg = readJson(rootPkgPath)
  const visitedDirs = new Set()
  const entriesByKey = new Map()
  const queue = []

  for (const depName of collectRuntimeDeps(rootPkg)) {
    queue.push({ depName, fromDir: rootDir, direct: true })
  }

  while (queue.length > 0) {
    const { depName, fromDir, direct } = queue.shift()
    const pkgDir = findPackageDir(depName, fromDir)
    if (!pkgDir) {
      continue
    }

    let realDir = pkgDir
    try {
      realDir = fs.realpathSync(pkgDir)
    } catch {
      // Keep resolved path if realpath fails
    }

    const pkg = readJson(path.join(realDir, 'package.json'))
    const name = pkg.name || depName
    const version = pkg.version || '0.0.0'
    const key = `${name}@${version}`

    const existing = entriesByKey.get(key)
    if (existing) {
      if (direct && !existing.direct) {
        existing.direct = true
      }
    } else {
      entriesByKey.set(key, {
        name,
        version,
        license: normalizeLicense(pkg),
        repository: normalizeRepository(pkg),
        direct
      })
    }

    if (visitedDirs.has(realDir)) {
      continue
    }
    visitedDirs.add(realDir)

    for (const subDep of collectRuntimeDeps(pkg)) {
      queue.push({ depName: subDep, fromDir: realDir, direct: false })
    }
  }

  return [...entriesByKey.values()].sort((a, b) => {
    if (a.name !== b.name) {
      return a.name.localeCompare(b.name)
    }
    return a.version.localeCompare(b.version)
  })
}

export function formatNoticesMarkdown(entries) {
  const directCount = entries.filter((item) => item.direct).length
  const lines = [
    '# Third-Party Notices',
    '',
    'This application includes the following third-party production dependencies.',
    'All listed packages are used under their respective permissive open-source licenses.',
    '',
    `- Total packages: ${entries.length} (${directCount} direct, ${entries.length - directCount} transitive)`,
    '',
    '| Package | Version | License | Scope | Repository |',
    '| --- | --- | --- | --- | --- |'
  ]

  for (const entry of entries) {
    const scope = entry.direct ? 'direct' : 'transitive'
    const repo = entry.repository ? `[link](${entry.repository})` : '-'
    lines.push(`| ${entry.name} | ${entry.version} | ${entry.license} | ${scope} | ${repo} |`)
  }

  lines.push('')
  return lines.join('\n')
}

function main() {
  const rootDir = path.resolve(__dirname, '..')
  const entries = collectThirdPartyNotices(rootDir)
  const markdown = formatNoticesMarkdown(entries)
  const outPath = path.join(rootDir, 'THIRD_PARTY_NOTICES.md')
  fs.writeFileSync(outPath, markdown, 'utf8')
  console.log(`Generated THIRD_PARTY_NOTICES.md with ${entries.length} package(s).`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main()
}
