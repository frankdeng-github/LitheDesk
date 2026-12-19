export const GITHUB_OWNER = 'frankdeng-github'
export const GITHUB_REPO = 'LitheDesk'
export const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/frankdeng-github/LitheDesk/releases/latest'
export const RELEASES_PAGE_URL =
  'https://github.com/frankdeng-github/LitheDesk/releases'

export type PackageKind =
  | 'win-nsis'
  | 'linux-rpm'
  | 'linux-deb'
  | 'linux-appimage'
  | 'unknown'

export type UpdateCheckSource = 'auto' | 'manual'

export interface UpdateAssetInfo {
  name: string
  downloadUrl: string
  sizeBytes: number
  kind: PackageKind
}

export interface UpdateCheckResult {
  status: 'update-available' | 'up-to-date' | 'blocked-offline' | 'skipped' | 'error'
  currentVersion: string
  latestVersion?: string
  releaseUrl?: string
  releaseNotes?: string
  publishedAt?: string
  recommendedAsset?: UpdateAssetInfo | null
  allAssets?: UpdateAssetInfo[]
  packageKind?: PackageKind
  usedOfflineBypass?: boolean
  error?: string
}

export interface UpdateDownloadProgressEvent {
  state: 'downloading' | 'completed' | 'canceled' | 'error'
  fileName: string
  downloadedBytes: number
  totalBytes: number
  savedPath?: string
  installCommand?: string | null
  targetInstallPath?: string | null
  canAutoInstall?: boolean
  packageKind?: PackageKind
  error?: string
}

export interface UpdateInstallResult {
  ok: boolean
  canceled?: boolean
  relaunching?: boolean
  error?: string
}

export interface UpdateSettings {
  autoCheckOnStartup: boolean
  ignoredVersion: string | null
}

const TRUSTED_DOWNLOAD_CDN_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
])

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]+/, '')
}

interface ParsedSemver {
  major: number
  minor: number
  patch: number
  prerelease: string | null
}

function parseSemver(raw: string): ParsedSemver {
  const cleaned = normalizeVersion(raw).split('+')[0] ?? ''
  const dashIdx = cleaned.indexOf('-')
  const core = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned
  const prerelease = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : null
  const parts = core.split('.')
  return {
    major: Number.parseInt(parts[0] ?? '0', 10) || 0,
    minor: Number.parseInt(parts[1] ?? '0', 10) || 0,
    patch: Number.parseInt(parts[2] ?? '0', 10) || 0,
    prerelease: prerelease && prerelease.length > 0 ? prerelease : null
  }
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)

  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1

  if (pa.prerelease === pb.prerelease) return 0
  if (pa.prerelease === null) return 1
  if (pb.prerelease === null) return -1
  return pa.prerelease < pb.prerelease ? -1 : pa.prerelease > pb.prerelease ? 1 : 0
}

export function isUpdateAvailable(currentVersion: string, latestTag: string): boolean {
  return compareSemver(currentVersion, latestTag) < 0
}

export function classifyAssetKind(fileName: string): PackageKind {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.exe')) return 'win-nsis'
  if (lower.endsWith('.rpm')) return 'linux-rpm'
  if (lower.endsWith('.deb')) return 'linux-deb'
  if (lower.endsWith('.appimage')) return 'linux-appimage'
  return 'unknown'
}

export function selectRecommendedAsset(
  assets: readonly UpdateAssetInfo[],
  packageKind: PackageKind
): UpdateAssetInfo | null {
  if (assets.length === 0) return null
  const exact = assets.find((asset) => asset.kind === packageKind)
  if (exact) return exact
  if (packageKind.startsWith('linux-')) {
    const appImage = assets.find((asset) => asset.kind === 'linux-appimage')
    if (appImage) return appImage
  }
  return assets[0] ?? null
}

export function formatPackageKindLabel(kind: PackageKind): string {
  switch (kind) {
    case 'win-nsis':
      return 'Windows 安装包 (.exe)'
    case 'linux-rpm':
      return 'Fedora / RHEL (.rpm)'
    case 'linux-deb':
      return 'Ubuntu / Debian (.deb)'
    case 'linux-appimage':
      return 'Linux 通用 (.AppImage)'
    default:
      return '通用安装包'
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

export function buildInstallCommand(
  savedPath: string,
  packageKind: PackageKind
): string | null {
  const quoted = `'${savedPath.replace(/'/g, "'\\''")}'`
  switch (packageKind) {
    case 'linux-rpm':
      return `sudo dnf --disablerepo='*' upgrade ${quoted}`
    case 'linux-deb':
      return `sudo apt install ${quoted}`
    case 'linux-appimage':
      return `chmod +x ${quoted} && ${quoted}`
    default:
      return null
  }
}

export function buildWindowsInstallerArgs(installDir: string | null): string[] {
  const base = ['--updated', '--force-run', '/S']
  const trimmed = installDir?.trim()
  if (trimmed) {
    // Per NSIS specification, /D= must be the final argument and must not be quoted.
    base.push(`/D=${trimmed}`)
  }
  return base
}

export function buildLinuxPackageInstallPlan(
  savedPath: string,
  packageKind: PackageKind,
  bins: { dnf?: boolean; rpm?: boolean; aptGet?: boolean; dpkg?: boolean }
): { command: string; args: string[] } | null {
  if (packageKind === 'linux-rpm') {
    if (bins.dnf) {
      return {
        command: 'pkexec',
        args: ['dnf', '--disablerepo=*', '--nogpgcheck', '-y', 'upgrade', savedPath]
      }
    }
    if (bins.rpm) {
      return {
        command: 'pkexec',
        args: ['rpm', '-U', savedPath]
      }
    }
    return null
  }

  if (packageKind === 'linux-deb') {
    if (bins.aptGet) {
      return {
        command: 'pkexec',
        args: ['apt-get', 'install', '-y', savedPath]
      }
    }
    if (bins.dpkg) {
      return {
        command: 'pkexec',
        args: ['dpkg', '-i', savedPath]
      }
    }
    return null
  }

  return null
}

export function resolveRelaunchExecPath(rawExecPath: string): string {
  return rawExecPath.replace(/\s+\(deleted\)$/, '')
}

export function isTrustedUpdateUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  const host = parsed.hostname.toLowerCase()
  if (host === 'api.github.com') {
    return parsed.pathname.startsWith(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/`)
  }
  if (host === 'github.com') {
    return parsed.pathname.startsWith(`/${GITHUB_OWNER}/${GITHUB_REPO}/`)
  }
  return TRUSTED_DOWNLOAD_CDN_HOSTS.has(host)
}
