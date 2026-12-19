import { useCallback, useEffect, useRef, useState } from 'react'

export type SaveStatus = 'saved' | 'unsaved' | 'saving'

interface UseAutoSaveOptions {
  documentPath: string | null
  content: string
  isDirty: boolean
  debounceMs?: number
  onSaved: (path: string, durationMs: number) => void
  onError: (message: string) => void
  onRequestSaveAs?: (content: string) => Promise<void>
}

export function useAutoSave({
  documentPath,
  content,
  isDirty,
  debounceMs = 1500,
  onSaved,
  onError,
  onRequestSaveAs
}: UseAutoSaveOptions) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const seqRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const latestPathRef = useRef<string | null>(documentPath)
  const latestContentRef = useRef<string>(content)

  latestPathRef.current = documentPath
  latestContentRef.current = content

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const performSave = useCallback(
    async (immediate: boolean): Promise<void> => {
      cancelPending()
      const currentPath = latestPathRef.current
      const currentContent = latestContentRef.current
      const mySeq = ++seqRef.current

      if (!currentPath) {
        if (immediate && onRequestSaveAs) {
          setSaveStatus('saving')
          try {
            await onRequestSaveAs(currentContent)
          } catch (err) {
            if (seqRef.current === mySeq) {
              setSaveStatus('unsaved')
              onError(err instanceof Error ? err.message : '另存为失败，请重试。')
            }
          }
        } else {
          try {
            await window.litheDesk.saveDraft('__untitled__', currentContent)
          } catch {
            // Draft failure is non-blocking
          }
        }
        return
      }

      setSaveStatus('saving')
      try {
        const result = await window.litheDesk.saveDocument(currentPath, currentContent)
        if (seqRef.current !== mySeq) return
        if (result.ok) {
          setSaveStatus('saved')
          onSaved(result.path, result.durationMs)
        } else {
          setSaveStatus('unsaved')
          onError(result.error || '保存失败，请检查文件权限或磁盘空间。')
        }
      } catch (err) {
        if (seqRef.current !== mySeq) return
        setSaveStatus('unsaved')
        onError(err instanceof Error ? err.message : '保存失败，请重试。')
      }
    },
    [cancelPending, onError, onRequestSaveAs, onSaved]
  )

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
  }, [isDirty, content, documentPath, debounceMs, cancelPending, performSave])

  const saveNow = useCallback(async () => {
    await performSave(true)
  }, [performSave])

  return {
    saveStatus,
    saveNow,
    cancelPending
  }
}
