import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import {
  DEFAULT_EDITOR_FONT_FAMILY,
  isEditorFontSelection,
  resolveEditorFontCss,
  type EditorFontSelection,
  type LocalFontInfo
} from '@shared/editor-fonts'
import {
  DEFAULT_EDITOR_ZOOM,
  clampEditorZoom,
  stepEditorZoom
} from '@shared/editor-zoom'
import type { AppSettings } from '@shared/contracts/shell'
import { isFontRenderingHealthy } from '../../editor/font-health'

interface NoticePayload {
  message: string
  actionLabel?: string
  onAction?: () => void
}

interface UseEditorAppearanceOptions {
  onError: (message: string) => void
  onInfo: (notice: NoticePayload) => void
}

export function useEditorAppearance({ onError, onInfo }: UseEditorAppearanceOptions) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [fontFamily, setFontFamily] = useState<EditorFontSelection>(DEFAULT_EDITOR_FONT_FAMILY)
  const [localFonts, setLocalFonts] = useState<LocalFontInfo[]>([])
  const [editorZoom, setEditorZoom] = useState(DEFAULT_EDITOR_ZOOM)
  const zoomPersistTimerRef = useRef<number | null>(null)

  useEffect(() => {
    document.documentElement.style.setProperty('--editor-zoom', String(editorZoom / 100))
  }, [editorZoom])

  const persistEditorZoom = useCallback((nextZoom: number) => {
    if (zoomPersistTimerRef.current !== null) {
      window.clearTimeout(zoomPersistTimerRef.current)
    }
    zoomPersistTimerRef.current = window.setTimeout(() => {
      zoomPersistTimerRef.current = null
      void window.litheDesk.updateSettings({ editorZoom: nextZoom }).catch(() => {})
    }, 250)
  }, [])

  const changeZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampEditorZoom(nextZoom)
      setEditorZoom(clamped)
      persistEditorZoom(clamped)
    },
    [persistEditorZoom]
  )

  const zoomIn = useCallback(() => {
    setEditorZoom((prev) => {
      const next = stepEditorZoom(prev, 'in')
      persistEditorZoom(next)
      return next
    })
  }, [persistEditorZoom])

  const zoomOut = useCallback(() => {
    setEditorZoom((prev) => {
      const next = stepEditorZoom(prev, 'out')
      persistEditorZoom(next)
      return next
    })
  }, [persistEditorZoom])

  const zoomReset = useCallback(() => {
    setEditorZoom(DEFAULT_EDITOR_ZOOM)
    persistEditorZoom(DEFAULT_EDITOR_ZOOM)
  }, [persistEditorZoom])

  useEffect(() => {
    const resolved = resolveEditorFontCss(fontFamily, isFontRenderingHealthy)
    document.documentElement.style.setProperty('--editor-font-family', resolved.cssFamily)
    if (resolved.fellBackFrom) {
      onInfo({
        message: `检测到「${resolved.fellBackFrom}」在当前系统渲染引擎下存在老式点阵叠字问题，已自动回退为安全衬线字体预览；导出 Word (.docx) 时仍会正常映射该字体。`
      })
    }
  }, [fontFamily, onInfo])

  const changeFontFamily = useCallback(
    (next: EditorFontSelection) => {
      setFontFamily(next)
      void window.litheDesk.updateSettings({ fontFamily: next }).catch((err) => {
        onError(err instanceof Error ? err.message : '保存字体设置失败。')
      })
    },
    [onError]
  )

  const hydrateFromBootstrap = useCallback(
    (settings: AppSettings, isActive: () => boolean) => {
      setFontFamily(
        isEditorFontSelection(settings.fontFamily)
          ? settings.fontFamily
          : DEFAULT_EDITOR_FONT_FAMILY
      )
      setEditorZoom(clampEditorZoom(settings.editorZoom))
      window.setTimeout(() => {
        void window.litheDesk
          .listLocalFonts()
          .then((fonts) => {
            if (isActive() && Array.isArray(fonts)) {
              setLocalFonts(fonts)
            }
          })
          .catch(() => {})
      }, 150)
    },
    []
  )

  return {
    editor,
    setEditor,
    fontFamily,
    localFonts,
    editorZoom,
    zoomIn,
    zoomOut,
    zoomReset,
    changeZoom,
    changeFontFamily,
    hydrateFromBootstrap
  }
}
