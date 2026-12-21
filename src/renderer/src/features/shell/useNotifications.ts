import { useCallback, useState } from 'react'

export interface InfoNotice {
  message: string
  actionLabel?: string
  onAction?: () => void
}

export function useNotifications() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoNotice, setInfoNotice] = useState<InfoNotice | null>(null)

  const reportError = useCallback((message: string) => {
    setErrorMessage(message)
  }, [])

  const clearError = useCallback(() => {
    setErrorMessage(null)
  }, [])

  const showInfo = useCallback((notice: InfoNotice) => {
    setInfoNotice(notice)
  }, [])

  const clearInfo = useCallback(() => {
    setInfoNotice(null)
  }, [])

  return {
    errorMessage,
    infoNotice,
    reportError,
    clearError,
    showInfo,
    clearInfo
  }
}
