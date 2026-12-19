const healthCache = new Map<string, boolean>()
let sharedCtx: CanvasRenderingContext2D | null | undefined

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (sharedCtx !== undefined) return sharedCtx
  if (typeof document === 'undefined') {
    sharedCtx = null
    return null
  }
  try {
    const canvas = document.createElement('canvas')
    sharedCtx = canvas.getContext('2d')
  } catch {
    sharedCtx = null
  }
  return sharedCtx
}

/**
 * Probes whether a CSS font-family renders CJK glyphs with normal horizontal advance
 * under the current Chromium/Electron font backend.
 * Detects legacy GB2312 embedded-bitmap fonts whose glyphs collapse/overlap on Linux Fontations.
 */
export function isFontRenderingHealthy(cssFamily: string): boolean {
  const cached = healthCache.get(cssFamily)
  if (cached !== undefined) return cached

  const ctx = getMeasureContext()
  if (!ctx) return true

  try {
    ctx.font = `16px ${cssFamily}, sans-serif`
    const w1 = ctx.measureText('仿').width
    const w4 = ctx.measureText('仿宋楷体').width
    const w8 = ctx.measureText('仿宋楷体公文测试').width
    const healthy = w1 > 0 && w4 >= w1 * 2.5 && w8 >= 72
    healthCache.set(cssFamily, healthy)
    return healthy
  } catch {
    return true
  }
}
