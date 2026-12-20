export const DEFAULT_EDITOR_ZOOM = 100
export const MIN_EDITOR_ZOOM = 50
export const MAX_EDITOR_ZOOM = 200
export const EDITOR_ZOOM_STEP = 10
export const EDITOR_ZOOM_PRESETS = [50, 75, 100, 125, 150, 175, 200] as const

export function clampEditorZoom(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_EDITOR_ZOOM
  }
  return Math.min(MAX_EDITOR_ZOOM, Math.max(MIN_EDITOR_ZOOM, Math.round(value)))
}

export function stepEditorZoom(
  current: number,
  direction: 'in' | 'out',
  step = EDITOR_ZOOM_STEP
): number {
  const safeCurrent = clampEditorZoom(current)
  const safeStep = Math.max(1, Math.round(step))
  if (direction === 'in') {
    const next = (Math.floor(safeCurrent / safeStep) + 1) * safeStep
    return clampEditorZoom(next)
  }
  const next = (Math.ceil(safeCurrent / safeStep) - 1) * safeStep
  return clampEditorZoom(next)
}

export function snapEditorZoomSlider(value: number): number {
  const clamped = clampEditorZoom(value)
  if (clamped >= 97 && clamped <= 103) {
    return DEFAULT_EDITOR_ZOOM
  }
  return clamped
}
