import { describe, expect, it } from 'vitest'
import {
  curateLocalFonts,
  parseFcListOutput,
  parseMacOsFontNames,
  parseWindowsFontNames
} from '../src/main/font-service'

describe('font-service 3-platform local font parsing', () => {
  it('parses Linux fc-list output, unescapes names, and prefers Chinese primary family', () => {
    const stdout = [
      '方正小标宋简体,FZXiaoBiaoSong\\-B05S',
      'Noto Sans CJK SC,Noto Sans CJK SC Light',
      'Noto Sans CJK SC,Noto Sans CJK SC Bold',
      'Noto Sans Hebrew'
    ].join('\n')

    const parsed = parseFcListOutput(stdout, false)
    expect(parsed.map((f) => f.family)).toEqual([
      '方正小标宋简体',
      'Noto Sans CJK SC',
      'Noto Sans CJK SC',
      'Noto Sans Hebrew'
    ])
    const curated = curateLocalFonts(parsed)
    expect(curated.map((f) => f.family)).toEqual(['方正小标宋简体', 'Noto Sans CJK SC'])
  })

  it('parses Windows PowerShell and reg query font lines and strips vertical @ fonts', () => {
    const stdout = [
      'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts',
      '    Microsoft YaHei & Microsoft YaHei UI (TrueType)    REG_SZ    msyh.ttc',
      '    @SimSun (TrueType)    REG_SZ    simsun.ttc',
      'SimHei',
      'Georgia'
    ].join('\n')

    const parsed = parseWindowsFontNames(stdout)
    const curated = curateLocalFonts(parsed)
    expect(curated.map((f) => f.family)).toEqual([
      'Microsoft YaHei',
      'Microsoft YaHei UI',
      'SimHei',
      'Georgia'
    ])
  })

  it('parses macOS CoreText family names and excludes internal dot-prefixed fonts', () => {
    const stdout = [
      '.AppleSystemUIFont',
      'PingFang SC',
      'Songti SC',
      'LXGW WenKai',
      'Noto Sans Syriac',
      'Menlo'
    ].join('\n')

    const parsed = parseMacOsFontNames(stdout)
    const curated = curateLocalFonts(parsed)
    expect(curated.map((f) => f.family)).toEqual([
      'LXGW WenKai',
      'PingFang SC',
      'Songti SC',
      'Menlo'
    ])
  })

  it('deduplicates case-insensitively and sorts CJK fonts before Latin fonts', () => {
    const curated = curateLocalFonts([
      { family: 'Inter', label: 'Inter', isCjk: false },
      { family: 'noto serif cjk sc', label: 'noto serif cjk sc', isCjk: false },
      { family: 'Noto Serif CJK SC', label: 'Noto Serif CJK SC', isCjk: true },
      { family: '宋体', label: '宋体', isCjk: true }
    ])
    expect(curated.map((f) => f.family)).toEqual([
      '宋体',
      'noto serif cjk sc',
      'Inter'
    ])
    expect(curated[1]?.isCjk).toBe(true)
  })
})
