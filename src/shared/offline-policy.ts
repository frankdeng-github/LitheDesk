export interface OfflinePolicyOptions {
  allowLan?: boolean
}

const ALLOWED_LOCAL_PROTOCOLS = new Set([
  'lithe-asset:',
  'file:',
  'data:',
  'blob:',
  'devtools:',
  'chrome-extension:'
])

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.')
  if (parts.length !== 4) return false
  const octets = parts.map((p) => {
    if (!/^\d+$/.test(p)) return -1
    const n = Number(p)
    return n >= 0 && n <= 255 ? n : -1
  })
  if (octets.some((o) => o < 0)) return false

  const a = octets[0]!
  const b = octets[1]!

  if (a === 10) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  return false
}

export function isUrlAllowedUnderOfflineLock(
  rawUrl: string,
  options?: OfflinePolicyOptions
): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (ALLOWED_LOCAL_PROTOCOLS.has(parsed.protocol)) {
    return true
  }

  const host = parsed.hostname.toLowerCase()
  if (LOOPBACK_HOSTS.has(host)) {
    return true
  }

  const allowLan = options?.allowLan !== false
  if (allowLan && isPrivateIpv4(host)) {
    return true
  }

  return false
}
