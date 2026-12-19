import { describe, expect, it } from 'vitest'
import { isUrlAllowedUnderOfflineLock } from '@shared/offline-policy'

describe('isUrlAllowedUnderOfflineLock', () => {
  it('allows loopback, RFC1918 LAN (by default), and local asset protocol', () => {
    expect(isUrlAllowedUnderOfflineLock('http://127.0.0.1:11434/api/tags')).toBe(true)
    expect(isUrlAllowedUnderOfflineLock('http://localhost:11434/v1/chat/completions')).toBe(true)
    expect(isUrlAllowedUnderOfflineLock('http://192.168.1.20:8000/v1/models')).toBe(true)
    expect(isUrlAllowedUnderOfflineLock('lithe-asset://local/assets/a.png')).toBe(true)
  })

  it('rejects RFC1918 LAN addresses when allowLan is false', () => {
    expect(isUrlAllowedUnderOfflineLock('http://192.168.1.20:8000/v1/models', { allowLan: false })).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('http://10.0.0.5:8080/health', { allowLan: false })).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('http://172.16.0.10:8000/v1/models', { allowLan: false })).toBe(false)
    // loopback remains allowed
    expect(isUrlAllowedUnderOfflineLock('http://127.0.0.1:11434/api/tags', { allowLan: false })).toBe(true)
  })

  it('blocks public internet URLs and malformed URLs', () => {
    expect(isUrlAllowedUnderOfflineLock('https://api.openai.com')).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('https://example.com')).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('not-a-valid-url')).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('')).toBe(false)
    expect(isUrlAllowedUnderOfflineLock('   ')).toBe(false)
  })
})
