import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { DetectedFontsInfo } from '@shared/ipc'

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
