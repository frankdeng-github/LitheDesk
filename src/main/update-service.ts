import { spawn } from 'node:child_process'
import { constants as fsConstants, promises as fs } from 'node:fs'
import path from 'node:path'
import {
  LATEST_RELEASE_API_URL,
  RELEASES_PAGE_URL,
  buildInstallCommand,
  buildLinuxPackageInstallPlan,
  buildWindowsInstallerArgs,
  classifyAssetKind,
  isTrustedUpdateUrl,
  isUpdateAvailable,
  normalizeVersion,
  resolveRelaunchExecPath,
  selectRecommendedAsset,
  type PackageKind,
  type UpdateAssetInfo,
  type UpdateCheckResult,
  type UpdateCheckSource,
  type UpdateDownloadProgressEvent,
  type UpdateInstallResult
} from '@shared/update-policy'

export function detectPackageKindFromEnv(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  osReleaseText = ''
): PackageKind {
  if (platform === 'win32') return 'win-nsis'
  if (platform === 'linux') {
    if (env.APPIMAGE) return 'linux-appimage'
    const lower = osReleaseText.toLowerCase()
    if (/\b(fedora|rhel|centos|rocky|alma|opensuse|suse)\b/.test(lower)) {
      return 'linux-rpm'
    }
    if (/\b(ubuntu|debian|linuxmint|pop|kali)\b/.test(lower)) {
      return 'linux-deb'
    }
    return 'linux-appimage'
  }
  return 'unknown'
}

let cachedPackageKind: PackageKind | null = null

export async function detectCurrentPackageKind(): Promise<PackageKind> {
  if (cachedPackageKind) return cachedPackageKind
  let osRelease = ''
  if (process.platform === 'linux') {
    try {
      osRelease = await fs.readFile('/etc/os-release', 'utf8')
    } catch {
      osRelease = ''
    }
  }
  cachedPackageKind = detectPackageKindFromEnv(process.platform, process.env, osRelease)
  return cachedPackageKind
}

interface GitHubReleaseAsset {
  name?: unknown
  browser_download_url?: unknown
  size?: unknown
}

interface GitHubReleasePayload {
  tag_name?: unknown
  html_url?: unknown
  body?: unknown
  published_at?: unknown
  assets?: unknown
}

export interface UpdateServiceOptions {
  currentVersion: string
  getDownloadsDir: () => string
  isOfflineLockEnabled: () => boolean
  isPackaged?: () => boolean
  getExecPath?: () => string
  getAppImagePath?: () => string | null
  detectPackageKind?: () => Promise<PackageKind>
  fetchImpl?: typeof fetch
  onProgress?: (event: UpdateDownloadProgressEvent) => void
}

export interface UpdateService {
  getCurrentVersion: () => string
  checkForUpdates: (source: UpdateCheckSource) => Promise<UpdateCheckResult>
  downloadAsset: (
    asset: UpdateAssetInfo
  ) => Promise<{ ok: boolean; savedPath?: string; error?: string }>
  installDownloadedUpdate: (callbacks: {
    onRelaunch: (execPath: string) => void
    onQuit: () => void
  }) => Promise<UpdateInstallResult>
  abortDownload: () => void
  getLastDownloaded: () => { path: string; kind: PackageKind } | null
}

async function isExecutableAvailable(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

export async function replaceAppImageAtomically(
  downloadedPath: string,
  targetAppImagePath: string
): Promise<void> {
  const resolvedSource = path.resolve(downloadedPath)
  const resolvedTarget = path.resolve(targetAppImagePath)
  const targetDir = path.dirname(resolvedTarget)
  const tmpPath = path.join(targetDir, `.lithedesk-update-${process.pid}-${Date.now()}.tmp`)

  try {
    await fs.copyFile(resolvedSource, tmpPath)
    await fs.chmod(tmpPath, 0o755)
    await fs.rename(tmpPath, resolvedTarget)
    if (resolvedSource !== resolvedTarget) {
      await fs.unlink(resolvedSource).catch(() => {})
    }
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  }
}

function sanitizeAssetFileName(name: string): string | null {
  const base = path.basename(name).replace(/[^\w.\-+]/g, '_')
  if (!base || base === '.' || base === '..') return null
  return base
}

export function createUpdateService(options: UpdateServiceOptions): UpdateService {
  const fetchFn = options.fetchImpl ?? fetch
  const detectKind = options.detectPackageKind ?? detectCurrentPackageKind
  const emitProgress = (event: UpdateDownloadProgressEvent) => {
    options.onProgress?.(event)
  }

  let activeAbortController: AbortController | null = null
  let lastDownloaded: { path: string; kind: PackageKind } | null = null

  const abortDownload = () => {
    if (activeAbortController) {
      activeAbortController.abort()
      activeAbortController = null
    }
  }

  const checkForUpdates = async (source: UpdateCheckSource): Promise<UpdateCheckResult> => {
    const currentVersion = normalizeVersion(options.currentVersion)

    if (source === 'auto') {
      if (process.env.LITHEDESK_SMOKE_TEST === '1') {
        return { status: 'skipped', currentVersion }
      }
      if (options.isOfflineLockEnabled()) {
        return { status: 'blocked-offline', currentVersion }
      }
    }

    const usedOfflineBypass = source === 'manual' && options.isOfflineLockEnabled()

    try {
      const response = await fetchFn(LATEST_RELEASE_API_URL, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'LitheDesk-Updater'
        },
        signal: AbortSignal.timeout(10000)
      })

      if (!response.ok) {
        return {
          status: 'error',
          currentVersion,
          releaseUrl: RELEASES_PAGE_URL,
          usedOfflineBypass,
          error:
            response.status === 404
              ? '尚未找到已发布的正式版本。'
              : `检查更新失败（HTTP ${response.status}），请稍后重试。`
        }
      }

      const data = (await response.json()) as GitHubReleasePayload
      const tagName = typeof data.tag_name === 'string' ? data.tag_name : ''
      if (!tagName) {
        return {
          status: 'error',
          currentVersion,
          releaseUrl: RELEASES_PAGE_URL,
          usedOfflineBypass,
          error: '发布信息缺少版本号，请打开下载页查看。'
        }
      }

      const latestVersion = normalizeVersion(tagName)
      const releaseUrl =
        typeof data.html_url === 'string' && isTrustedUpdateUrl(data.html_url)
          ? data.html_url
          : RELEASES_PAGE_URL
      const releaseNotes = typeof data.body === 'string' ? data.body.trim() : ''
      const publishedAt = typeof data.published_at === 'string' ? data.published_at : undefined

      const rawAssets = Array.isArray(data.assets) ? (data.assets as GitHubReleaseAsset[]) : []
      const allAssets: UpdateAssetInfo[] = []
      for (const item of rawAssets) {
        const name = typeof item.name === 'string' ? item.name : ''
        const url =
          typeof item.browser_download_url === 'string' ? item.browser_download_url : ''
        const sizeBytes = typeof item.size === 'number' && item.size >= 0 ? item.size : 0
        if (!name || !url || !isTrustedUpdateUrl(url)) continue
        allAssets.push({
          name,
          downloadUrl: url,
          sizeBytes,
          kind: classifyAssetKind(name)
        })
      }

      const packageKind = await detectKind()
      const recommendedAsset = selectRecommendedAsset(allAssets, packageKind)

      if (isUpdateAvailable(currentVersion, tagName)) {
        return {
          status: 'update-available',
          currentVersion,
          latestVersion,
          releaseUrl,
          releaseNotes,
          publishedAt,
          recommendedAsset,
          allAssets,
          packageKind,
          usedOfflineBypass
        }
      }

      return {
        status: 'up-to-date',
        currentVersion,
        latestVersion,
        releaseUrl,
        packageKind,
        usedOfflineBypass
      }
    } catch (err) {
      return {
        status: 'error',
        currentVersion,
        releaseUrl: RELEASES_PAGE_URL,
        usedOfflineBypass,
        error:
          err instanceof Error && err.name === 'TimeoutError'
            ? '检查更新超时，请检查网络连接或直接打开发布页。'
            : '无法连接 GitHub Releases，请检查网络或代理设置。'
      }
    }
  }

  const fetchFollowingTrustedRedirects = async (
    initialUrl: string,
    signal: AbortSignal
  ): Promise<Response> => {
    let currentUrl = initialUrl
    for (let hops = 0; hops < 6; hops += 1) {
      if (!isTrustedUpdateUrl(currentUrl)) {
        throw new Error('下载链接不在受信任的 GitHub 域名范围内。')
      }
      const response = await fetchFn(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'LitheDesk-Updater'
        },
        signal
      })
      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextLocation = response.headers.get('location')!
        currentUrl = new URL(nextLocation, currentUrl).toString()
        continue
      }
      return response
    }
    throw new Error('下载重定向次数过多。')
  }

  const downloadAsset = async (
    asset: UpdateAssetInfo
  ): Promise<{ ok: boolean; savedPath?: string; error?: string }> => {
    if (!isTrustedUpdateUrl(asset.downloadUrl)) {
      const error = '已拒绝不受信任的更新下载地址。'
      emitProgress({
        state: 'error',
        fileName: asset.name,
        downloadedBytes: 0,
        totalBytes: asset.sizeBytes,
        packageKind: asset.kind,
        error
      })
      return { ok: false, error }
    }

    const safeName = sanitizeAssetFileName(asset.name)
    if (!safeName) {
      const error = '无效的安装包文件名。'
      emitProgress({
        state: 'error',
        fileName: asset.name,
        downloadedBytes: 0,
        totalBytes: asset.sizeBytes,
        packageKind: asset.kind,
        error
      })
      return { ok: false, error }
    }

    abortDownload()
    const controller = new AbortController()
    activeAbortController = controller

    const downloadsDir = path.resolve(options.getDownloadsDir())
    const finalPath = path.join(downloadsDir, safeName)
    const partPath = path.join(downloadsDir, `.${safeName}.lithedesk-part`)
    let fileHandle: fs.FileHandle | null = null
    let downloadedBytes = 0
    let totalBytes = asset.sizeBytes

    const cleanupPart = async () => {
      if (fileHandle) {
        await fileHandle.close().catch(() => {})
        fileHandle = null
      }
      await fs.unlink(partPath).catch(() => {})
    }

    try {
      await fs.mkdir(downloadsDir, { recursive: true })
      const response = await fetchFollowingTrustedRedirects(
        asset.downloadUrl,
        controller.signal
      )
      if (!response.ok || !response.body) {
        throw new Error(`下载失败（HTTP ${response.status}）。`)
      }

      const contentLength = Number.parseInt(response.headers.get('content-length') ?? '0', 10)
      if (Number.isFinite(contentLength) && contentLength > 0) {
        totalBytes = contentLength
      }

      fileHandle = await fs.open(partPath, 'w')
      const reader = response.body.getReader()
      let lastEmitAt = 0

      emitProgress({
        state: 'downloading',
        fileName: safeName,
        downloadedBytes: 0,
        totalBytes,
        packageKind: asset.kind
      })

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.byteLength === 0) continue
        await fileHandle.write(value)
        downloadedBytes += value.byteLength
        const now = Date.now()
        if (now - lastEmitAt >= 120) {
          lastEmitAt = now
          emitProgress({
            state: 'downloading',
            fileName: safeName,
            downloadedBytes,
            totalBytes,
            packageKind: asset.kind
          })
        }
      }

      await fileHandle.close()
      fileHandle = null
      await fs.rename(partPath, finalPath)
      lastDownloaded = { path: finalPath, kind: asset.kind }

      const installCommand = buildInstallCommand(finalPath, asset.kind)
      const isPackaged = options.isPackaged?.() ?? false
      const execPath = options.getExecPath?.() ?? process.execPath
      const appImagePath = options.getAppImagePath?.() ?? null
      const targetInstallPath =
        asset.kind === 'win-nsis'
          ? isPackaged
            ? path.dirname(execPath)
            : null
          : asset.kind === 'linux-appimage'
            ? appImagePath
            : isPackaged
              ? path.dirname(resolveRelaunchExecPath(execPath))
              : null
      const canAutoInstall =
        asset.kind === 'win-nsis' ||
        asset.kind === 'linux-rpm' ||
        asset.kind === 'linux-deb' ||
        (asset.kind === 'linux-appimage' && Boolean(appImagePath))

      emitProgress({
        state: 'completed',
        fileName: safeName,
        downloadedBytes,
        totalBytes: Math.max(totalBytes, downloadedBytes),
        savedPath: finalPath,
        installCommand,
        targetInstallPath,
        canAutoInstall,
        packageKind: asset.kind
      })

      return { ok: true, savedPath: finalPath }
    } catch (err) {
      await cleanupPart()
      const aborted =
        controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')
      if (aborted) {
        emitProgress({
          state: 'canceled',
          fileName: safeName,
          downloadedBytes,
          totalBytes,
          packageKind: asset.kind
        })
        return { ok: false, error: '已取消下载。' }
      }
      const message = err instanceof Error ? err.message : '下载安装包失败，请重试。'
      emitProgress({
        state: 'error',
        fileName: safeName,
        downloadedBytes,
        totalBytes,
        packageKind: asset.kind,
        error: message
      })
      return { ok: false, error: message }
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null
      }
    }
  }

  const installDownloadedUpdate = async (callbacks: {
    onRelaunch: (execPath: string) => void
    onQuit: () => void
  }): Promise<UpdateInstallResult> => {
    if (!lastDownloaded) {
      return { ok: false, error: '未找到已下载的安装包。' }
    }

    const { path: savedPath, kind } = lastDownloaded
    const isPackaged = options.isPackaged?.() ?? false
    const execPath = options.getExecPath?.() ?? process.execPath

    if (kind === 'win-nsis') {
      const installDir = isPackaged ? path.dirname(execPath) : null
      const args = buildWindowsInstallerArgs(installDir)
      return new Promise<UpdateInstallResult>((resolve) => {
        try {
          const child = spawn(savedPath, args, {
            detached: true,
            stdio: 'ignore',
            windowsVerbatimArguments: true
          })
          child.once('error', (err) => {
            resolve({
              ok: false,
              error: `启动安装程序失败：${err.message}`
            })
          })
          child.once('spawn', () => {
            child.unref()
            setTimeout(() => callbacks.onQuit(), 250)
            resolve({ ok: true, relaunching: true })
          })
        } catch (err) {
          resolve({
            ok: false,
            error: err instanceof Error ? err.message : '启动安装程序失败。'
          })
        }
      })
    }

    if (kind === 'linux-appimage') {
      const targetAppImage = options.getAppImagePath?.() ?? null
      if (!targetAppImage) {
        await fs.chmod(savedPath, 0o755).catch(() => {})
        return {
          ok: false,
          error: '当前未从 AppImage 启动，请打开下载目录手动运行新版 AppImage。'
        }
      }
      try {
        await replaceAppImageAtomically(savedPath, targetAppImage)
        setTimeout(() => callbacks.onRelaunch(targetAppImage), 200)
        return { ok: true, relaunching: true }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? `替换 AppImage 失败：${err.message}` : '替换 AppImage 失败。'
        }
      }
    }

    if (kind === 'linux-rpm' || kind === 'linux-deb') {
      const [hasPkexec, hasDnf, hasRpm, hasAptGet, hasDpkg] = await Promise.all([
        isExecutableAvailable('/usr/bin/pkexec'),
        isExecutableAvailable('/usr/bin/dnf'),
        isExecutableAvailable('/usr/bin/rpm'),
        isExecutableAvailable('/usr/bin/apt-get'),
        isExecutableAvailable('/usr/bin/dpkg')
      ])
      if (!hasPkexec) {
        return {
          ok: false,
          error: '当前系统缺少图形提权组件 pkexec，请展开下方手动命令完成升级。'
        }
      }
      const plan = buildLinuxPackageInstallPlan(savedPath, kind, {
        dnf: hasDnf,
        rpm: hasRpm,
        aptGet: hasAptGet,
        dpkg: hasDpkg
      })
      if (!plan) {
        return {
          ok: false,
          error: '未找到可用的系统包管理器，请展开下方手动命令完成升级。'
        }
      }

      return new Promise<UpdateInstallResult>((resolve) => {
        let stderr = ''
        const child = spawn(plan.command, plan.args, {
          stdio: ['ignore', 'ignore', 'pipe']
        })
        child.stderr?.on('data', (chunk: Buffer) => {
          stderr += chunk.toString('utf8')
        })
        child.once('error', (err) => {
          resolve({
            ok: false,
            error: `无法启动系统授权安装：${err.message}`
          })
        })
        child.once('close', (code) => {
          if (code === 0) {
            const relaunchPath = resolveRelaunchExecPath(execPath)
            setTimeout(() => callbacks.onRelaunch(relaunchPath), 200)
            resolve({ ok: true, relaunching: true })
            return
          }
          if (code === 126) {
            resolve({
              ok: false,
              canceled: true,
              error: '已取消管理员授权，未覆盖安装。'
            })
            return
          }
          const detail = stderr.trim().split(/\r?\n/).slice(-3).join(' ')
          resolve({
            ok: false,
            error: detail
              ? `覆盖安装失败：${detail}`
              : `覆盖安装失败（退出码 ${code ?? 'unknown'}），可展开下方手动命令重试。`
          })
        })
      })
    }

    return {
      ok: false,
      error: '当前安装包类型暂不支持自动覆盖安装，请打开下载目录手动安装。'
    }
  }

  return {
    getCurrentVersion: () => normalizeVersion(options.currentVersion),
    checkForUpdates,
    downloadAsset,
    installDownloadedUpdate,
    abortDownload,
    getLastDownloaded: () => lastDownloaded
  }
}
