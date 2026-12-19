import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')

describe('release packaging config', () => {
  it('configures electron-builder.yml with required targets, zh_CN, and exclusions', () => {
    const configPath = path.join(ROOT_DIR, 'electron-builder.yml')
    expect(fs.existsSync(configPath)).toBe(true)

    const content = fs.readFileSync(configPath, 'utf8')
    expect(content).toContain('AppImage')
    expect(content).toContain('deb')
    expect(content).toContain('rpm')
    expect(content).toContain('nsis')
    expect(content).toContain('zh_CN')
    expect(content).toContain('!tests/')
    expect(content).toContain('!.jj/')
  })

  it('pins packageManager in package.json for GitHub Actions pnpm setup', () => {
    const pkgPath = path.join(ROOT_DIR, 'package.json')
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { packageManager?: string }
    expect(pkg.packageManager).toMatch(/^pnpm@/)
  })

  it('configures release workflow with license check, tests, and platform builds', () => {
    const workflowPath = path.join(ROOT_DIR, '.github', 'workflows', 'release.yml')
    expect(fs.existsSync(workflowPath)).toBe(true)

    const content = fs.readFileSync(workflowPath, 'utf8')
    expect(content).toContain('pnpm check:licenses')
    expect(content).toContain('pnpm test')
    expect(content).toContain('pnpm dist:win')
    expect(content).toContain('pnpm dist:linux')
    expect(content).toContain('apt-get install -y rpm')
    expect(content).toContain('dist/*.rpm')
  })

  it('includes non-empty icon assets for svg, png, and ico', () => {
    for (const icon of ['icon.svg', 'icon.png', 'icon.ico']) {
      const iconPath = path.join(ROOT_DIR, 'build', icon)
      expect(fs.existsSync(iconPath)).toBe(true)
      const stat = fs.statSync(iconPath)
      expect(stat.size).toBeGreaterThan(0)
    }
  })
})
