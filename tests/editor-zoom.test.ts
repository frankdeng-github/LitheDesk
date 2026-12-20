import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EDITOR_ZOOM,
  MAX_EDITOR_ZOOM,
  MIN_EDITOR_ZOOM,
  clampEditorZoom,
  snapEditorZoomSlider,
  stepEditorZoom
} from '../src/shared/editor-zoom'

describe('editor-zoom helpers', () => {
  it('clamps invalid and out-of-range values safely', () => {
    expect(clampEditorZoom(undefined)).toBe(DEFAULT_EDITOR_ZOOM)
    expect(clampEditorZoom(Number.NaN)).toBe(DEFAULT_EDITOR_ZOOM)
    expect(clampEditorZoom(10)).toBe(MIN_EDITOR_ZOOM)
    expect(clampEditorZoom(999)).toBe(MAX_EDITOR_ZOOM)
    expect(clampEditorZoom(124.6)).toBe(125)
  })

  it('steps cleanly to multiples of 10 within bounds', () => {
    expect(stepEditorZoom(100, 'in')).toBe(110)
    expect(stepEditorZoom(100, 'out')).toBe(90)
    expect(stepEditorZoom(107, 'in')).toBe(110)
    expect(stepEditorZoom(107, 'out')).toBe(100)
    expect(stepEditorZoom(200, 'in')).toBe(200)
    expect(stepEditorZoom(50, 'out')).toBe(50)
  })

  it('magnetically snaps slider values near 100%', () => {
    expect(snapEditorZoomSlider(97)).toBe(100)
    expect(snapEditorZoomSlider(100)).toBe(100)
    expect(snapEditorZoomSlider(103)).toBe(100)
    expect(snapEditorZoomSlider(96)).toBe(96)
    expect(snapEditorZoomSlider(104)).toBe(104)
  })
})
