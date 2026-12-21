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
    expect(content).not.toContain('electronDist:')
    expect(content).toContain('dev.lithedesk.app.metainfo.xml=/usr/share/metainfo/dev.lithedesk.app.metainfo.xml')
  })

  it('keeps Electron slimming guardrails without excluding cmaps or license files', () => {
    const configPath = path.join(ROOT_DIR, 'electron-builder.yml')
    const content = fs.readFileSync(configPath, 'utf8')
    expect(content).toContain('compression: maximum')
    expect(content).toContain('electronLanguages:')
    expect(content).toContain('- zh-CN')
    expect(content).toContain('- en-US')
    expect(content).toContain("!node_modules/lucide-react/**")
    expect(content).toContain("!node_modules/@tiptap/**")
    expect(content).toContain("!node_modules/@napi-rs/**")
    expect(content).toContain("!node_modules/pdfjs-dist/build/**")
    expect(content).toContain("!node_modules/pdfjs-dist/legacy/image_decoders/**")
    expect(content).toContain("!node_modules/docx/dist/index.umd.cjs")
    expect(content).toContain("!node_modules/mammoth/mammoth.browser.js")
    expect(content).toContain("!node_modules/jszip/dist/**")
    expect(content).toContain("!node_modules/pako/dist/**")
    expect(content).toContain("!node_modules/**/*.map")
    expect(content).not.toContain("!node_modules/pdfjs-dist/cmaps/**")
    expect(content).not.toContain("!node_modules/**/LICENSE*")
  })

  it('includes valid AppStream metainfo and real GitHub homepage', () => {
    const metainfoPath = path.join(ROOT_DIR, 'build', 'dev.lithedesk.app.metainfo.xml')
    expect(fs.existsSync(metainfoPath)).toBe(true)
    const xml = fs.readFileSync(metainfoPath, 'utf8')
    expect(xml).toContain('<id>dev.lithedesk.app</id>')
    expect(xml).toContain('<metadata_license>CC0-1.0</metadata_license>')
    expect(xml).toContain('<project_license>MIT</project_license>')
    expect(xml).toContain('<launchable type="desktop-id">lithedesk.desktop</launchable>')
    expect(xml).toContain('https://github.com/frankdeng-github/LitheDesk')

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as {
      homepage?: string
      version?: string
    }
    expect(pkg.homepage).toBe('https://github.com/frankdeng-github/LitheDesk')
    expect(xml).toContain(`<release version="${pkg.version}"`)
  })

  it('pins packageManager in package.json for GitHub Actions pnpm setup', () => {
    const pkgPath = path.join(ROOT_DIR, 'package.json')
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      packageManager?: string
      scripts?: Record<string, string>
    }
    expect(pkg.packageManager).toMatch(/^pnpm@/)
    expect(pkg.scripts?.['dist:linux']).toContain('--publish never')
    expect(pkg.scripts?.['dist:win']).toContain('--publish never')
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
    expect(content).toContain('publish-release:')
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
