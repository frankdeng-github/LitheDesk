import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateDownloadProgressEvent } from '@shared/update-policy'
import {
  createUpdateService,
  detectPackageKindFromEnv,
  replaceAppImageAtomically
} from '../src/main/update-service'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lithedesk-update-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('detectPackageKindFromEnv', () => {
  it('detects windows, appimage, fedora rpm, ubuntu deb, and fallback', () => {
    expect(detectPackageKindFromEnv('win32', {})).toBe('win-nsis')
    expect(detectPackageKindFromEnv('linux', { APPIMAGE: '/x/LitheDesk.AppImage' })).toBe(
      'linux-appimage'
    )
    expect(detectPackageKindFromEnv('linux', {}, 'ID=fedora\nVERSION_ID=45\n')).toBe('linux-rpm')
    expect(detectPackageKindFromEnv('linux', {}, 'ID=ubuntu\nPRETTY_NAME="Ubuntu 24.04"\n')).toBe(
      'linux-deb'
    )
    expect(detectPackageKindFromEnv('linux', {}, 'ID=arch\n')).toBe('linux-appimage')
    expect(detectPackageKindFromEnv('darwin', {})).toBe('unknown')
  })
})

describe('createUpdateService', () => {
  it('blocks auto check silently without calling fetch when offline lock is enabled', async () => {
    const fetchSpy = vi.fn<typeof fetch>()
    const service = createUpdateService({
      currentVersion: '0.1.2',
      getDownloadsDir: () => makeTempDir(),
      isOfflineLockEnabled: () => true,
      detectPackageKind: async () => 'linux-rpm',
      fetchImpl: fetchSpy
    })

    const res = await service.checkForUpdates('auto')
    expect(res.status).toBe('blocked-offline')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('returns update-available with recommended rpm asset on manual check', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          tag_name: 'v0.2.0',
          html_url: 'https://github.com/frankdeng-github/LitheDesk/releases/tag/v0.2.0',
          body: '新增自动更新提示',
          published_at: '2026-12-20T00:00:00Z',
          assets: [
            {
              name: 'LitheDesk.Setup.0.2.0.exe',
              browser_download_url:
                'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/LitheDesk.Setup.0.2.0.exe',
              size: 100
            },
            {
              name: 'lithedesk-0.2.0.x86_64.rpm',
              browser_download_url:
                'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/lithedesk-0.2.0.x86_64.rpm',
              size: 200
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })

    const service = createUpdateService({
      currentVersion: '0.1.2',
      getDownloadsDir: () => makeTempDir(),
      isOfflineLockEnabled: () => true,
      detectPackageKind: async () => 'linux-rpm',
      fetchImpl: fetchSpy
    })

    const res = await service.checkForUpdates('manual')
    expect(res.status).toBe('update-available')
    expect(res.latestVersion).toBe('0.2.0')
    expect(res.recommendedAsset?.name).toBe('lithedesk-0.2.0.x86_64.rpm')
    expect(res.usedOfflineBypass).toBe(true)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('streams download into temp dir, emits progress, and builds installCommand', async () => {
    const downloadsDir = makeTempDir()
    const events: UpdateDownloadProgressEvent[] = []
    const payload = Buffer.from('fake-rpm-binary-content')

    const fetchSpy = vi.fn<typeof fetch>(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(payload)
          controller.close()
        }
      })
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Length': String(payload.byteLength) }
      })
    })

    const service = createUpdateService({
      currentVersion: '0.1.2',
      getDownloadsDir: () => downloadsDir,
      isOfflineLockEnabled: () => true,
      isPackaged: () => true,
      getExecPath: () => '/opt/LitheDesk/lithedesk',
      fetchImpl: fetchSpy,
      onProgress: (e) => events.push(e)
    })

    const res = await service.downloadAsset({
      name: 'lithedesk-0.2.0.x86_64.rpm',
      downloadUrl:
        'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/lithedesk-0.2.0.x86_64.rpm',
      sizeBytes: payload.byteLength,
      kind: 'linux-rpm'
    })

    expect(res.ok).toBe(true)
    expect(res.savedPath).toBe(path.join(downloadsDir, 'lithedesk-0.2.0.x86_64.rpm'))
    expect(fs.readFileSync(res.savedPath!)).toEqual(payload)
    expect(events[0]?.state).toBe('downloading')
    const last = events[events.length - 1]
    expect(last?.state).toBe('completed')
    expect(last?.installCommand).toContain("sudo dnf --disablerepo='*' upgrade")
    expect(last?.canAutoInstall).toBe(true)
    expect(last?.targetInstallPath).toBe('/opt/LitheDesk')
    expect(fs.readdirSync(downloadsDir)).toEqual(['lithedesk-0.2.0.x86_64.rpm'])
  })

  it('replaces an existing AppImage atomically with executable permissions', async () => {
    const dir = makeTempDir()
    const targetAppImage = path.join(dir, 'LitheDesk.AppImage')
    const downloadedAppImage = path.join(dir, 'LitheDesk-0.2.0.AppImage')
    fs.writeFileSync(targetAppImage, 'old-appimage-bytes')
    fs.writeFileSync(downloadedAppImage, 'new-appimage-bytes')

    await replaceAppImageAtomically(downloadedAppImage, targetAppImage)

    expect(fs.readFileSync(targetAppImage, 'utf8')).toBe('new-appimage-bytes')
    expect(fs.existsSync(downloadedAppImage)).toBe(false)
    const mode = fs.statSync(targetAppImage).mode & 0o777
    expect(mode & 0o111).toBeGreaterThan(0)
  })

  it('rejects untrusted download URLs before fetching', async () => {
    const fetchSpy = vi.fn<typeof fetch>()
    const service = createUpdateService({
      currentVersion: '0.1.2',
      getDownloadsDir: () => makeTempDir(),
      isOfflineLockEnabled: () => false,
      fetchImpl: fetchSpy
    })

    const res = await service.downloadAsset({
      name: 'evil.exe',
      downloadUrl: 'https://evil.example.com/evil.exe',
      sizeBytes: 123,
      kind: 'win-nsis'
    })

    expect(res.ok).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
