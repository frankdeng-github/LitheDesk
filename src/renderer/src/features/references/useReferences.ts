import { useCallback, useState } from 'react'
import type { ReferenceDocSummary } from '@shared/ipc'

export interface UseReferencesOptions {
  onError: (message: string) => void
}

export function useReferences({ onError }: UseReferencesOptions) {
  const [references, setReferences] = useState<ReferenceDocSummary[]>([])
  const [referencesBusy, setReferencesBusy] = useState(false)

  const hydrateFromBootstrap = useCallback((refs: ReferenceDocSummary[]) => {
    setReferences(refs)
  }, [])

  const handleAddReferenceFiles = useCallback(async () => {
    setReferencesBusy(true)
    try {
      const updated = await window.litheDesk.addReferenceFiles()
      setReferences(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加参考资料失败。')
    } finally {
      setReferencesBusy(false)
    }
  }, [onError])

  const handleDropReferencePaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.addReferencePaths(paths)
        setReferences(updated)
      } catch (err) {
        onError(err instanceof Error ? err.message : '添加拖入的参考资料失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [onError]
  )

  const handleToggleReference = useCallback(
    async (refId: string, enabled: boolean) => {
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.toggleReference(refId, enabled)
        setReferences(updated)
      } catch (err) {
        onError(err instanceof Error ? err.message : '更新参考资料状态失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [onError]
  )

  const handleRemoveReference = useCallback(
    async (refId: string) => {
      setReferencesBusy(true)
      try {
        const updated = await window.litheDesk.removeReference(refId)
        setReferences(updated)
      } catch (err) {
        onError(err instanceof Error ? err.message : '移除参考资料失败。')
      } finally {
        setReferencesBusy(false)
      }
    },
    [onError]
  )

  return {
    references,
    referencesBusy,
    hydrateFromBootstrap,
    handleAddReferenceFiles,
    handleDropReferencePaths,
    handleToggleReference,
    handleRemoveReference
  }
}
