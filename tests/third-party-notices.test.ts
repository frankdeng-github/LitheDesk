import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM script without .d.ts declaration file
import { formatNoticesMarkdown } from '../scripts/generate-third-party-notices.mjs'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')

describe('third-party notices', () => {
  it('formats notices entries into expected markdown table', () => {
    const md = formatNoticesMarkdown([
      {
        name: 'alpha-pkg',
        version: '1.2.3',
        license: 'MIT',
        repository: 'https://example.com/alpha',
        direct: true
      },
      {
        name: 'beta-pkg',
        version: '0.4.0',
        license: 'Apache-2.0',
        repository: '',
        direct: false
      }
    ])

    expect(md).toContain('# Third-Party Notices')
    expect(md).toContain('Total packages: 2 (1 direct, 1 transitive)')
    expect(md).toContain('| alpha-pkg | 1.2.3 | MIT | direct | [link](https://example.com/alpha) |')
    expect(md).toContain('| beta-pkg | 0.4.0 | Apache-2.0 | transitive | - |')
  })

  it('has generated THIRD_PARTY_NOTICES.md with core dependencies and no forbidden licenses', () => {
    const noticesPath = path.join(ROOT_DIR, 'THIRD_PARTY_NOTICES.md')
    expect(fs.existsSync(noticesPath)).toBe(true)

    const content = fs.readFileSync(noticesPath, 'utf8')
    const coreDeps = ['react', '@tiptap/core', 'mammoth', 'pdfjs-dist', 'docx']
    for (const dep of coreDeps) {
      expect(content).toContain(dep)
    }

    const forbiddenLicenses = ['GPL-3.0', 'AGPL-3.0', 'LGPL-2.1']
    const rows = content
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| Package |') && !line.startsWith('| ---'))

    for (const row of rows) {
      const cols = row.split('|').map((c) => c.trim())
      const license = cols[3] || ''
      const isPermissiveDual = /\bMIT\b/.test(license) && /\bOR\b/.test(license)
      if (isPermissiveDual) {
        continue
      }
      for (const forbidden of forbiddenLicenses) {
        expect(license).not.toContain(forbidden)
      }
    }
  })
})
