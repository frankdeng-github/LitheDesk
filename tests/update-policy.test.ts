import { describe, expect, it } from 'vitest'
import {
  buildInstallCommand,
  buildLinuxPackageInstallPlan,
  buildWindowsInstallerArgs,
  classifyAssetKind,
  compareSemver,
  formatBytes,
  formatPackageKindLabel,
  isTrustedUpdateUrl,
  isUpdateAvailable,
  normalizeVersion,
  resolveRelaunchExecPath,
  selectRecommendedAsset,
  type UpdateAssetInfo
} from '@shared/update-policy'

describe('update-policy version comparison', () => {
  it('normalizes version strings by trimming and stripping v prefix', () => {
    expect(normalizeVersion('v0.1.2')).toBe('0.1.2')
    expect(normalizeVersion(' V1.2.3 ')).toBe('1.2.3')
    expect(normalizeVersion('0.2.0')).toBe('0.2.0')
  })

  it('compares semver correctly including prereleases', () => {
    expect(compareSemver('0.1.2', '0.1.3')).toBe(-1)
    expect(compareSemver('v0.1.2', '0.1.2')).toBe(0)
    expect(compareSemver('0.2.0', '0.1.9')).toBe(1)
    expect(compareSemver('1.0.0', '0.9.9')).toBe(1)
    expect(compareSemver('0.2.0-beta.1', '0.2.0')).toBe(-1)
    expect(compareSemver('0.2.0', '0.2.0-beta.1')).toBe(1)

    expect(isUpdateAvailable('0.1.2', 'v0.1.3')).toBe(true)
    expect(isUpdateAvailable('0.1.2', 'v0.1.2')).toBe(false)
    expect(isUpdateAvailable('0.2.0', 'v0.1.9')).toBe(false)
  })
})

describe('update-policy assets and install commands', () => {
  const assets: UpdateAssetInfo[] = [
    {
      name: 'LitheDesk.Setup.0.2.0.exe',
      downloadUrl: 'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/LitheDesk.Setup.0.2.0.exe',
      sizeBytes: 146_000_000,
      kind: 'win-nsis'
    },
    {
      name: 'LitheDesk-0.2.0.AppImage',
      downloadUrl: 'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/LitheDesk-0.2.0.AppImage',
      sizeBytes: 163_000_000,
      kind: 'linux-appimage'
    },
    {
      name: 'lithedesk-0.2.0.x86_64.rpm',
      downloadUrl: 'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/lithedesk-0.2.0.x86_64.rpm',
      sizeBytes: 108_000_000,
      kind: 'linux-rpm'
    },
    {
      name: 'lithedesk_0.2.0_amd64.deb',
      downloadUrl: 'https://github.com/frankdeng-github/LitheDesk/releases/download/v0.2.0/lithedesk_0.2.0_amd64.deb',
      sizeBytes: 126_000_000,
      kind: 'linux-deb'
    }
  ]

  it('classifies asset extensions accurately', () => {
    expect(classifyAssetKind('LitheDesk.Setup.0.2.0.exe')).toBe('win-nsis')
    expect(classifyAssetKind('lithedesk-0.2.0.x86_64.rpm')).toBe('linux-rpm')
    expect(classifyAssetKind('lithedesk_0.2.0_amd64.deb')).toBe('linux-deb')
    expect(classifyAssetKind('LitheDesk-0.2.0.AppImage')).toBe('linux-appimage')
    expect(classifyAssetKind('checksums.txt')).toBe('unknown')
  })

  it('selects recommended asset with linux AppImage fallback', () => {
    expect(selectRecommendedAsset(assets, 'win-nsis')?.kind).toBe('win-nsis')
    expect(selectRecommendedAsset(assets, 'linux-rpm')?.kind).toBe('linux-rpm')
    expect(selectRecommendedAsset(assets, 'linux-deb')?.kind).toBe('linux-deb')
    expect(selectRecommendedAsset(assets, 'linux-appimage')?.kind).toBe('linux-appimage')

    const withoutRpm = assets.filter((a) => a.kind !== 'linux-rpm')
    expect(selectRecommendedAsset(withoutRpm, 'linux-rpm')?.kind).toBe('linux-appimage')
    expect(selectRecommendedAsset([], 'win-nsis')).toBeNull()
  })

  it('builds safe install commands and labels', () => {
    expect(formatPackageKindLabel('linux-rpm')).toContain('Fedora')
    expect(formatBytes(1024 * 1024 * 12.5)).toBe('12.5 MB')
    expect(buildInstallCommand("/tmp/frank's/lithedesk.rpm", 'linux-rpm')).toBe(
      "sudo dnf --disablerepo='*' upgrade '/tmp/frank'\\''s/lithedesk.rpm'"
    )
    expect(buildInstallCommand('/home/user/lithedesk.deb', 'linux-deb')).toBe(
      "sudo apt install '/home/user/lithedesk.deb'"
    )
    expect(buildInstallCommand('/home/user/LitheDesk.AppImage', 'linux-appimage')).toBe(
      "chmod +x '/home/user/LitheDesk.AppImage' && '/home/user/LitheDesk.AppImage'"
    )
    expect(buildInstallCommand('C:\\Downloads\\setup.exe', 'win-nsis')).toBeNull()
  })

  it('validates trusted GitHub update URLs strictly', () => {
    expect(
      isTrustedUpdateUrl('https://api.github.com/repos/frankdeng-github/LitheDesk/releases/latest')
    ).toBe(true)
    expect(
      isTrustedUpdateUrl('https://github.com/frankdeng-github/LitheDesk/releases/tag/v0.2.0')
    ).toBe(true)
    expect(
      isTrustedUpdateUrl('https://objects.githubusercontent.com/github-production-release-asset/123')
    ).toBe(true)
    expect(
      isTrustedUpdateUrl('https://release-assets.githubusercontent.com/asset/123')
    ).toBe(true)

    expect(
      isTrustedUpdateUrl('http://api.github.com/repos/frankdeng-github/LitheDesk/releases/latest')
    ).toBe(false)
    expect(isTrustedUpdateUrl('https://github.com/other/repo/releases/latest')).toBe(false)
    expect(isTrustedUpdateUrl('https://evil.example.com/LitheDesk.exe')).toBe(false)
    expect(isTrustedUpdateUrl('file:///etc/passwd')).toBe(false)
  })

  it('builds dynamic Windows NSIS args with unquoted trailing /D=', () => {
    expect(buildWindowsInstallerArgs('D:\\My Apps\\LitheDesk')).toEqual([
      '--updated',
      '--force-run',
      '/S',
      '/D=D:\\My Apps\\LitheDesk'
    ])
    expect(buildWindowsInstallerArgs(null)).toEqual(['--updated', '--force-run', '/S'])
    expect(buildWindowsInstallerArgs('   ')).toEqual(['--updated', '--force-run', '/S'])
  })

  it('builds Linux pkexec package install plans with safe fallbacks', () => {
    expect(
      buildLinuxPackageInstallPlan('/home/frank/a.rpm', 'linux-rpm', { dnf: true, rpm: true })
    ).toEqual({
      command: 'pkexec',
      args: ['dnf', '--disablerepo=*', '--nogpgcheck', '-y', 'upgrade', '/home/frank/a.rpm']
    })
    expect(
      buildLinuxPackageInstallPlan('/home/frank/a.rpm', 'linux-rpm', { dnf: false, rpm: true })
    ).toEqual({
      command: 'pkexec',
      args: ['rpm', '-U', '/home/frank/a.rpm']
    })
    expect(
      buildLinuxPackageInstallPlan('/home/frank/a.deb', 'linux-deb', { aptGet: true, dpkg: true })
    ).toEqual({
      command: 'pkexec',
      args: ['apt-get', 'install', '-y', '/home/frank/a.deb']
    })
    expect(
      buildLinuxPackageInstallPlan('/home/frank/a.deb', 'linux-deb', { aptGet: false, dpkg: true })
    ).toEqual({
      command: 'pkexec',
      args: ['dpkg', '-i', '/home/frank/a.deb']
    })
    expect(buildLinuxPackageInstallPlan('/home/frank/a.AppImage', 'linux-appimage', {})).toBeNull()
  })

  it('strips trailing deleted marker when resolving relaunch execPath', () => {
    expect(resolveRelaunchExecPath('/opt/LitheDesk/lithedesk (deleted)')).toBe(
      '/opt/LitheDesk/lithedesk'
    )
    expect(resolveRelaunchExecPath('/opt/LitheDesk/lithedesk')).toBe('/opt/LitheDesk/lithedesk')
  })
})
