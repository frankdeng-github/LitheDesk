import { describe, expect, it } from 'vitest'
import { evaluateSpdxExpression } from '../scripts/check-licenses.mjs'

describe('evaluateSpdxExpression', () => {
  it('allows approved permissive licenses and permissive OR branches', () => {
    const allowed = [
      'MIT',
      'Apache-2.0',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'ISC',
      'MIT OR GPL-3.0'
    ]
    for (const expr of allowed) {
      const result = evaluateSpdxExpression(expr)
      expect(result.allowed, `expected "${expr}" to be allowed, got: ${result.reason}`).toBe(true)
    }
  })

  it('strictly rejects copyleft, unlicensed, and empty expressions', () => {
    const rejected = [
      'GPL-3.0',
      'AGPL-3.0',
      'LGPL-2.1',
      'MPL-2.0',
      'UNLICENSED',
      ''
    ]
    for (const expr of rejected) {
      const result = evaluateSpdxExpression(expr)
      expect(result.allowed, `expected "${expr}" to be rejected`).toBe(false)
    }
  })

  it('rejects AND expressions when any branch is disallowed', () => {
    expect(evaluateSpdxExpression('MIT AND GPL-3.0').allowed).toBe(false)
    expect(evaluateSpdxExpression('MIT AND Apache-2.0').allowed).toBe(true)
  })
})
