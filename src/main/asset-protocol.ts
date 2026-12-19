import { promises as fs } from 'node:fs'
import path from 'node:path'
import { protocol } from 'electron'

const MIME_BY_EXT = new Map<string, string>([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.bmp', 'image/bmp'],
  ['.avif', 'image/avif']
])

export type SafeAssetResolution =
  | { ok: true; filePath: string; mimeType: string }
  | { ok: false; reason: string }

/**
 * Pure helper to validate and resolve a `lithe-asset://` path against allowed root directories.
 * Strictly blocks path traversal (`..`), disallowed extensions, and paths outside allowed roots.
 */
export function resolveSafeAssetPath(
  rawUrlPath: string,
  allowedRoots: string[]
): SafeAssetResolution {
  if (typeof rawUrlPath !== 'string' || !rawUrlPath.trim()) {
    return { ok: false, reason: 'Empty asset path' }
  }

  if (allowedRoots.length === 0) {
    return { ok: false, reason: 'No allowed asset roots configured' }
  }

  let decoded: string
  try {
    decoded = decodeURIComponent(rawUrlPath)
  } catch {
    return { ok: false, reason: 'Malformed URL encoding' }
  }

  // Strip query string / fragment if present.
  const clean = decoded.split('?')[0]?.split('#')[0] ?? ''
  if (!clean || clean.includes('\0')) {
    return { ok: false, reason: 'Invalid characters in asset path' }
  }

  // Reject explicit parent-directory traversal segments before resolving.
  const normalizedSlashes = clean.replace(/\\/g, '/')
  if (normalizedSlashes.split('/').some((seg) => seg === '..')) {
    return { ok: false, reason: 'Path traversal is not allowed' }
  }

  const resolvedPath = path.resolve(clean)
  const ext = path.extname(resolvedPath).toLowerCase()
  const mimeType = MIME_BY_EXT.get(ext)
  if (!mimeType) {
    return { ok: false, reason: `Unsupported image extension: ${ext || '(none)'}` }
  }

  const insideAllowedRoot = allowedRoots.some((root) => {
    const resolvedRoot = path.resolve(root)
    const rel = path.relative(resolvedRoot, resolvedPath)
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
  })

  if (!insideAllowedRoot) {
    return { ok: false, reason: 'Asset path is outside allowed workspace roots' }
  }

  return { ok: true, filePath: resolvedPath, mimeType }
}

export function registerAssetSchemePrivileged(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'lithe-asset',
      privileges: {
        standard: false,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true
      }
    }
  ])
}

export function registerAssetProtocol(getAllowedRoots: () => string[]): void {
  protocol.handle('lithe-asset', async (request) => {
    let rawPath = request.url.replace(/^lithe-asset:\/\/local/i, '')
    rawPath = rawPath.replace(/^lithe-asset:\/\//i, '')

    const resolved = resolveSafeAssetPath(rawPath, getAllowedRoots())
    if (!resolved.ok) {
      return new Response(resolved.reason, { status: 403 })
    }

    try {
      const data = await fs.readFile(resolved.filePath)
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': resolved.mimeType,
          'Cache-Control': 'private, max-age=3600'
        }
      })
    } catch {
      return new Response('Asset not found', { status: 404 })
    }
  })
}
