import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { DetectedFontsInfo, LocalFontInfo } from '@shared/ipc'

const execFileAsync = promisify(execFile)

interface GbFontSpec {
  label: string
  aliases: string[]
}

const GB9704_FONTS: GbFontSpec[] = [
  {
    label: '方正小标宋简体',
    aliases: ['方正小标宋简体', 'FZXiaoBiaoSong-B05S', 'FZXiaoBiaoSong']
  },
  {
    label: '仿宋_GB2312',
    aliases: ['仿宋_GB2312', 'FangSong_GB2312', 'FangSong']
  },
  {
    label: '黑体',
    aliases: ['黑体', 'SimHei']
  },
  {
    label: '楷体_GB2312',
    aliases: ['楷体_GB2312', 'KaiTi_GB2312', 'KaiTi']
  }
]

const OPEN_SOURCE_CJK_PATTERNS = [
  'noto serif sc',
  'noto sans sc',
  'noto serif cjk',
  'noto sans cjk',
  'source han serif',
  'source han sans',
  '思源宋体',
  '思源黑体',
  'wenquanyi',
  'wqy'
]

const fontCache = new Map<string, DetectedFontsInfo>()

async function collectFontFamiliesViaFcList(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync('fc-list', [':', 'family'], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024
    })
    const families = new Set<string>()
    for (const line of stdout.split(/\r?\n/)) {
      for (const part of line.split(',')) {
        const cleaned = part.trim()
        if (cleaned) families.add(cleaned)
      }
    }
    return Array.from(families)
  } catch {
    return []
  }
}

async function collectFontFamiliesFromWindowsDirs(): Promise<string[]> {
  const winDir = process.env.WINDIR ?? 'C:\\Windows'
  const dirs = [path.join(winDir, 'Fonts')]
  if (process.env.LOCALAPPDATA) {
    dirs.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'))
  }

  const found: string[] = []
  for (const dir of dirs) {
    try {
      const entries = await fs.readdir(dir)
      for (const entry of entries) {
        const lower = entry.toLowerCase()
        if (lower.includes('simhei')) found.push('SimHei')
        if (lower.includes('fangsong') || lower.includes('simfang')) found.push('FangSong_GB2312')
        if (lower.includes('kaiti') || lower.includes('simkai')) found.push('KaiTi_GB2312')
        if (lower.includes('fzxbs') || lower.includes('xiaobiaosong')) found.push('FZXiaoBiaoSong-B05S')
        if (lower.includes('notosanssc')) found.push('Noto Sans SC')
        if (lower.includes('notoserifsc')) found.push('Noto Serif SC')
        if (lower.includes('notosanscjk')) found.push('Noto Sans CJK SC')
        if (lower.includes('notoserifcjk')) found.push('Noto Serif CJK SC')
      }
    } catch {
      // Directory may not exist or be unreadable
    }
  }
  return Array.from(new Set(found))
}

async function listBundledOflFiles(bundledFontsDir?: string): Promise<string[]> {
  if (!bundledFontsDir) return []
  try {
    const entries = await fs.readdir(bundledFontsDir)
    return entries
      .filter((name) => /\.(woff2?|ttf|otf)$/i.test(name))
      .sort()
  } catch {
    return []
  }
}

/**
 * Detects locally installed GB/T 9704 official document fonts and open-source CJK fonts.
 * Results are cached per bundledFontsDir and gracefully degrade if system font tools are unavailable.
 */
export async function detectSystemFonts(bundledFontsDir?: string): Promise<DetectedFontsInfo> {
  const cacheKey = bundledFontsDir ? path.resolve(bundledFontsDir) : '__default__'
  const cached = fontCache.get(cacheKey)
  if (cached) {
    return {
      ...cached,
      matchedGbFonts: [...cached.matchedGbFonts],
      missingGbFonts: [...cached.missingGbFonts],
      openSourceFonts: [...cached.openSourceFonts],
      bundledOflFiles: [...cached.bundledOflFiles]
    }
  }

  const families =
    process.platform === 'win32'
      ? await collectFontFamiliesFromWindowsDirs()
      : await collectFontFamiliesViaFcList()

  const lowerFamilies = families.map((f) => f.toLowerCase())

  const matchedGbFonts: string[] = []
  const missingGbFonts: string[] = []

  for (const spec of GB9704_FONTS) {
    const matched = spec.aliases.some((alias) => {
      const target = alias.toLowerCase()
      return lowerFamilies.some((installed) => installed === target || installed.includes(target))
    })
    if (matched) {
      matchedGbFonts.push(spec.label)
    } else {
      missingGbFonts.push(spec.label)
    }
  }

  const openSourceFonts = families.filter((family) => {
    const lower = family.toLowerCase()
    return OPEN_SOURCE_CJK_PATTERNS.some((pattern) => lower.includes(pattern))
  })

  const bundledOflFiles = await listBundledOflFiles(bundledFontsDir)

  const info: DetectedFontsInfo = {
    hasGb9704Set: matchedGbFonts.length === GB9704_FONTS.length,
    matchedGbFonts,
    missingGbFonts,
    openSourceFonts: Array.from(new Set(openSourceFonts)).sort(),
    bundledOflFiles
  }

  fontCache.set(cacheKey, info)
  return {
    ...info,
    matchedGbFonts: [...info.matchedGbFonts],
    missingGbFonts: [...info.missingGbFonts],
    openSourceFonts: [...info.openSourceFonts],
    bundledOflFiles: [...info.bundledOflFiles]
  }
}

function formatForExt(ext: string): string {
  switch (ext) {
    case '.woff2':
      return 'woff2'
    case '.woff':
      return 'woff'
    case '.otf':
      return 'opentype'
    default:
      return 'truetype'
  }
}

function inferFontRuleMeta(fileName: string): { family: string; weight: string } | null {
  const lower = fileName.toLowerCase()
  const isBold = lower.includes('bold')
  const weight = isBold ? '700' : '400'
  if (lower.includes('notoserif') || lower.includes('serif')) {
    return { family: 'Noto Serif SC', weight }
  }
  if (lower.includes('notosans') || lower.includes('sans')) {
    return { family: 'Noto Sans SC', weight }
  }
  if (lower.includes('jetbrains') || lower.includes('mono')) {
    return { family: 'JetBrains Mono', weight }
  }
  return null
}

/**
 * Loads bundled local OFL font files into inline `@font-face` CSS rules (no external CDN).
 */
export async function loadBundledOflFontCss(bundledFontsDir: string): Promise<string> {
  const files = await listBundledOflFiles(bundledFontsDir)
  if (files.length === 0) return ''

  const rules: string[] = []
  for (const fileName of files) {
    const meta = inferFontRuleMeta(fileName)
    if (!meta) continue
    const ext = path.extname(fileName).toLowerCase()
    const fullPath = path.join(bundledFontsDir, fileName)
    try {
      const data = await fs.readFile(fullPath)
      const mime =
        ext === '.woff2'
          ? 'font/woff2'
          : ext === '.woff'
            ? 'font/woff'
            : ext === '.otf'
              ? 'font/otf'
              : 'font/ttf'
      const dataUri = `data:${mime};base64,${data.toString('base64')}`
      rules.push(
        `@font-face { font-family: "${meta.family}"; src: url("${dataUri}") format("${formatForExt(ext)}"); font-weight: ${meta.weight}; font-style: normal; font-display: block; }`
      )
    } catch {
      // Skip unreadable font file
    }
  }

  return rules.join('\n')
}

const CJK_FONT_KEYWORDS = [
  'cjk',
  ' sc',
  ' tc',
  ' hk',
  'pingfang',
  'songti',
  'kaiti',
  'heiti',
  'fangsong',
  'simsun',
  'simhei',
  'simfang',
  'simkai',
  'yahei',
  'stsong',
  'stkaiti',
  'stfangsong',
  'stxihei',
  'source han',
  'noto sans sc',
  'noto serif sc',
  'noto sans cjk',
  'noto serif cjk',
  'lxgw',
  'wenkai',
  'hiragino',
  'sarasa',
  'harmonyos',
  'misans',
  'wenquanyi',
  'wqy',
  'droid sans fallback',
  'fzxiao',
  'fzfang',
  'fzkai'
]

const CURATED_LATIN_KEYWORDS = [
  'inter',
  'sf pro',
  'segoe ui',
  'georgia',
  'times new roman',
  'palatino',
  'garamond',
  'cambria',
  'calibri',
  'helvetica',
  'arial',
  'roboto',
  'open sans',
  'lato',
  'ibm plex',
  'jetbrains mono',
  'fira code',
  'source code pro',
  'cascadia',
  'consolas',
  'menlo',
  'monaco',
  'dejavu',
  'liberation',
  'ubuntu',
  'cantarell'
]

export function isLikelyCjkFontName(name: string): boolean {
  if (/\p{Script=Han}/u.test(name)) return true
  const lower = name.toLowerCase()
  return CJK_FONT_KEYWORDS.some((kw) => lower.includes(kw))
}

export function isCuratedLatinFontName(name: string): boolean {
  const lower = name.toLowerCase()
  return CURATED_LATIN_KEYWORDS.some((kw) => lower.includes(kw))
}

function unescapeFcListName(raw: string): string {
  return raw.replace(/\\-/g, '-').replace(/\\,/g, ',').trim()
}

export function parseFcListOutput(stdout: string, assumeCjk: boolean): LocalFontInfo[] {
  const results: LocalFontInfo[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    // Split on unescaped commas
    const segments = trimmed
      .split(/(?<!\\),/)
      .map(unescapeFcListName)
      .filter((s) => s.length > 0)
    if (segments.length === 0) continue
    // Prefer a Chinese-named primary family so aliases like "方正小标宋简体,FZXiaoBiaoSong-B05S"
    // and weight variants like "Noto Sans CJK SC,Noto Sans CJK SC Light" collapse cleanly.
    const hanSegment = segments.find((s) => /\p{Script=Han}/u.test(s))
    const primary = hanSegment ?? segments[0]!
    results.push({
      family: primary,
      label: primary,
      isCjk: assumeCjk || isLikelyCjkFontName(primary)
    })
  }
  return results
}

export function parseWindowsFontNames(stdout: string): LocalFontInfo[] {
  const results: LocalFontInfo[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let candidate = trimmed
    // Handle `reg query` lines: "Microsoft YaHei (TrueType)    REG_SZ    msyh.ttc"
    const regMatch = trimmed.match(/^(.+?)\s+REG_(?:EXPAND_)?SZ\s+/i)
    if (regMatch) {
      candidate = regMatch[1]!.trim()
    } else if (/^HKEY_/i.test(trimmed)) {
      continue
    }
    candidate = candidate
      .replace(/\s*\((?:TrueType|OpenType|All res|VGA res)\)\s*$/i, '')
      .trim()
    for (const part of candidate.split('&')) {
      const cleaned = part.trim()
      if (!cleaned || cleaned.startsWith('@')) continue
      results.push({
        family: cleaned,
        label: cleaned,
        isCjk: isLikelyCjkFontName(cleaned)
      })
    }
  }
  return results
}

export function parseMacOsFontNames(stdout: string): LocalFontInfo[] {
  const results: LocalFontInfo[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const cleaned = line.trim()
    if (!cleaned || cleaned.startsWith('.') || cleaned.startsWith('@')) continue
    results.push({
      family: cleaned,
      label: cleaned,
      isCjk: isLikelyCjkFontName(cleaned)
    })
  }
  return results
}

export function curateLocalFonts(
  rawEntries: readonly LocalFontInfo[],
  limit = 80
): LocalFontInfo[] {
  const byKey = new Map<string, LocalFontInfo>()
  for (const entry of rawEntries) {
    const family = entry.family.trim()
    if (!family || family.startsWith('.') || family.startsWith('@')) continue
    if (/[\u0000-\u001f\u007f]/.test(family)) continue
    const isCjk = entry.isCjk || isLikelyCjkFontName(family)
    if (!isCjk && !isCuratedLatinFontName(family)) continue

    const key = family.toLowerCase()
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { family, label: entry.label.trim() || family, isCjk })
    } else if (isCjk && !existing.isCjk) {
      byKey.set(key, { family: existing.family, label: existing.label, isCjk: true })
    }
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    if (a.isCjk !== b.isCjk) return a.isCjk ? -1 : 1
    const aHan = /\p{Script=Han}/u.test(a.label)
    const bHan = /\p{Script=Han}/u.test(b.label)
    if (aHan !== bHan) return aHan ? -1 : 1
    return a.label.localeCompare(b.label, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' })
  })

  return sorted.slice(0, limit)
}

let localFontsCache: LocalFontInfo[] | null = null

async function listLocalFontsLinux(): Promise<LocalFontInfo[]> {
  const raw: LocalFontInfo[] = []
  try {
    const { stdout } = await execFileAsync('fc-list', [':lang=zh', 'family'], {
      timeout: 4000,
      maxBuffer: 4 * 1024 * 1024
    })
    raw.push(...parseFcListOutput(stdout, true))
  } catch {
    // Continue to full fc-list scan
  }
  try {
    const { stdout } = await execFileAsync('fc-list', [':', 'family'], {
      timeout: 4000,
      maxBuffer: 4 * 1024 * 1024
    })
    raw.push(...parseFcListOutput(stdout, false))
  } catch {
    // Fontconfig unavailable
  }
  return curateLocalFonts(raw)
}

async function listLocalFontsWindows(): Promise<LocalFontInfo[]> {
  try {
    const script =
      '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }'
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 4000, maxBuffer: 4 * 1024 * 1024 }
    )
    const parsed = curateLocalFonts(parseWindowsFontNames(stdout))
    if (parsed.length > 0) return parsed
  } catch {
    // Fall back to registry query
  }

  const regEntries: LocalFontInfo[] = []
  for (const key of [
    'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts',
    'HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'
  ]) {
    try {
      const { stdout } = await execFileAsync('reg', ['query', key], {
        timeout: 4000,
        maxBuffer: 4 * 1024 * 1024
      })
      regEntries.push(...parseWindowsFontNames(stdout))
    } catch {
      // Registry key may be empty or unreadable
    }
  }
  const fromReg = curateLocalFonts(regEntries)
  if (fromReg.length > 0) return fromReg

  const fromDirs = await collectFontFamiliesFromWindowsDirs()
  return curateLocalFonts(
    fromDirs.map((family) => ({ family, label: family, isCjk: isLikelyCjkFontName(family) }))
  )
}

async function listLocalFontsMacOs(): Promise<LocalFontInfo[]> {
  try {
    const jxa =
      "ObjC.import('CoreText'); var a = $.CTFontManagerCopyAvailableFontFamilyNames(); var r = []; for (var i = 0; i < a.count; i++) r.push(ObjC.unwrap(a.objectAtIndex(i))); r.join('\\n');"
    const { stdout } = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', jxa], {
      timeout: 4000,
      maxBuffer: 4 * 1024 * 1024
    })
    const parsed = curateLocalFonts(parseMacOsFontNames(stdout))
    if (parsed.length > 0) return parsed
  } catch {
    // Fall back to directory filename scan
  }

  const home = process.env.HOME ?? ''
  const dirs = [
    '/System/Library/Fonts',
    '/Library/Fonts',
    ...(home ? [path.join(home, 'Library', 'Fonts')] : [])
  ]
  const raw: LocalFontInfo[] = []
  for (const dir of dirs) {
    try {
      const entries = await fs.readdir(dir)
      for (const entry of entries) {
        if (!/\.(ttf|otf|ttc)$/i.test(entry)) continue
        const base = entry.replace(/\.(ttf|otf|ttc)$/i, '').replace(/[-_]+/g, ' ').trim()
        if (base) {
          raw.push({ family: base, label: base, isCjk: isLikelyCjkFontName(base) })
        }
      }
    } catch {
      // Directory may not exist
    }
  }
  return curateLocalFonts(raw)
}

/**
 * Lists curated locally installed fonts across Linux, Windows, and macOS.
 * Only font family names are read (no font binaries loaded into RAM), and results are cached in-memory.
 */
export async function listLocalEditorFonts(): Promise<LocalFontInfo[]> {
  if (localFontsCache) {
    return localFontsCache.map((item) => ({ ...item }))
  }

  let result: LocalFontInfo[] = []
  try {
    if (process.platform === 'win32') {
      result = await listLocalFontsWindows()
    } else if (process.platform === 'darwin') {
      result = await listLocalFontsMacOs()
    } else {
      result = await listLocalFontsLinux()
    }
  } catch {
    result = []
  }

  localFontsCache = result
  return result.map((item) => ({ ...item }))
}
