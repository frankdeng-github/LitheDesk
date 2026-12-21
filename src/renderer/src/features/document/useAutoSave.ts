import { useCallback, useEffect, useRef, useState } from 'react'
import type { SaveResult } from '@shared/ipc'
import type { SaveStatus } from '@shared/contracts/document'

export type { SaveStatus }

interface UseAutoSaveOptions {
  documentPath: string | null
  content: string
  isDirty: boolean
  title?: string
  initialStatus?: SaveStatus
  debounceMs?: number
  onSaved: (path: string, durationMs: number) => void
  onError: (message: string) => void
  onRequestSaveAs?: (content: string) => Promise<void>
  onCustomSave?: (path: string, content: string) => Promise<SaveResult>
}

export function useAutoSave({
  documentPath,
  content,
  isDirty,
  title,
  initialStatus = 'saved',
  debounceMs = 800,
  onSaved,
  onError,
  onRequestSaveAs,
  onCustomSave
}: UseAutoSaveOptions) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(initialStatus)
  const seqRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const latestPathRef = useRef<string | null>(documentPath)
  const latestContentRef = useRef<string>(content)
  const latestTitleRef = useRef<string | undefined>(title)
  const latestIsDirtyRef = useRef<boolean>(isDirty)
  const latestStatusRef = useRef<SaveStatus>(saveStatus)
  const latestCustomSaveRef = useRef(onCustomSave)

  latestPathRef.current = documentPath
  latestContentRef.current = content
  latestTitleRef.current = title
  latestIsDirtyRef.current = isDirty
  latestStatusRef.current = saveStatus
  latestCustomSaveRef.current = onCustomSave

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const performSave = useCallback(
    async (immediate: boolean): Promise<boolean> => {
      cancelPending()
      const currentPath = latestPathRef.current
      const currentContent = latestContentRef.current
      const currentTitle = latestTitleRef.current
      const mySeq = ++seqRef.current

      if (!currentPath) {
        if (immediate && onRequestSaveAs) {
          setSaveStatus('saving')
          try {
            await onRequestSaveAs(currentContent)
            return true
          } catch (err) {
            if (seqRef.current === mySeq) {
              setSaveStatus('unsaved')
              onError(err instanceof Error ? err.message : '另存为失败，请重试。')
            }
            return false
          }
        }
        if (currentContent.trim().length === 0) {
          try {
            await window.litheDesk.clearDraft('__untitled__')
          } catch {
            // Draft cleanup failure is non-blocking
          }
          if (seqRef.current === mySeq) {
            setSaveStatus('saved')
          }
          return true
        }
        try {
          await window.litheDesk.saveDraft('__untitled__', currentContent, currentTitle)
          if (seqRef.current === mySeq) {
            setSaveStatus('draft-saved')
          }
          return true
        } catch {
          return false
        }
      }

      setSaveStatus('saving')
      try {
        const customSave = latestCustomSaveRef.current
        const result = customSave
          ? await customSave(currentPath, currentContent)
          : await window.litheDesk.saveDocument(currentPath, currentContent)
        if (seqRef.current !== mySeq) return true
        if (result.ok) {
          setSaveStatus('saved')
          onSaved(result.path, result.durationMs)
          return true
        }
        setSaveStatus('unsaved')
        onError(result.error || '保存失败，请检查文件权限或磁盘空间。')
        return false
      } catch (err) {
        if (seqRef.current !== mySeq) return true
        setSaveStatus('unsaved')
        onError(err instanceof Error ? err.message : '保存失败，请重试。')
        return false
      }
    },
    [cancelPending, onError, onRequestSaveAs, onSaved]
  )

  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    cancelPending()
    const currentPath = latestPathRef.current
    const currentContent = latestContentRef.current
    const dirty = latestIsDirtyRef.current
    const status = latestStatusRef.current

    if (currentPath) {
      if (!dirty && status !== 'unsaved') {
        return true
      }
      return performSave(false)
    }

    if (currentContent.trim().length > 0 && (dirty || status === 'unsaved')) {
      return performSave(false)
    }
    return true
  }, [cancelPending, performSave])

  const markDraftSaved = useCallback(() => {
    cancelPending()
    setSaveStatus('draft-saved')
  }, [cancelPending])

  useEffect(() => {
    if (!isDirty) {
      setSaveStatus('saved')
      cancelPending()
      return
    }
    setSaveStatus('unsaved')
    cancelPending()
    timerRef.current = window.setTimeout(() => {
      void performSave(false)
    }, debounceMs)

    return cancelPending
  }, [isDirty, content, documentPath, title, debounceMs, cancelPending, performSave])

  useEffect(() => {
    const onBlur = () => {
      if (latestIsDirtyRef.current && latestStatusRef.current === 'unsaved') {
        void flushPendingSave()
      }
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        onBlur()
      }
    }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [flushPendingSave])

  const saveNow = useCallback(async () => {
    await performSave(true)
  }, [performSave])

  return {
    saveStatus,
    saveNow,
    flushPendingSave,
    markDraftSaved,
    cancelPending
  }
}
