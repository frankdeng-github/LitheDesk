import { useEffect, useRef } from 'react'
import type { MenuCommand } from '@shared/contracts/shell'

export interface AppCommandHandlers {
  onNewDocument: () => void | Promise<void>
  onOpenFile: () => void | Promise<void>
  onOpenFolder: () => void | Promise<void>
  onSave: () => void | Promise<void>
  onSaveAs: () => void | Promise<void>
  onToggleSidebar: () => void
  onToggleOutline: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
  onOpenExport: () => void
  onOpenSettings: () => void
  onCheckUpdates: () => void | Promise<void>
}

export function useAppCommands(handlers: AppCommandHandlers): void {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    const dispatch: Partial<Record<MenuCommand, () => void | Promise<void>>> = {
      'new-document': () => handlersRef.current.onNewDocument(),
      'open-file': () => handlersRef.current.onOpenFile(),
      'open-folder': () => handlersRef.current.onOpenFolder(),
      save: () => handlersRef.current.onSave(),
      'save-as': () => handlersRef.current.onSaveAs(),
      'toggle-sidebar': () => handlersRef.current.onToggleSidebar(),
      'toggle-outline': () => handlersRef.current.onToggleOutline(),
      'zoom-in': () => handlersRef.current.onZoomIn(),
      'zoom-out': () => handlersRef.current.onZoomOut(),
      'zoom-reset': () => handlersRef.current.onZoomReset(),
      'open-export': () => handlersRef.current.onOpenExport(),
      'open-settings': () => handlersRef.current.onOpenSettings(),
      'check-updates': () => handlersRef.current.onCheckUpdates()
    }
    return window.litheDesk.onMenuCommand((command) => {
      const handler = dispatch[command]
      if (handler) {
        void handler()
      }
    })
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (!mod) return
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        if (event.shiftKey) void handlersRef.current.onSaveAs()
        else void handlersRef.current.onSave()
      } else if (key === 'n') {
        event.preventDefault()
        void handlersRef.current.onNewDocument()
      } else if (key === 'o') {
        event.preventDefault()
        if (event.shiftKey) void handlersRef.current.onOpenFolder()
        else void handlersRef.current.onOpenFile()
      } else if (event.key === '\\') {
        event.preventDefault()
        handlersRef.current.onToggleSidebar()
      } else if (key === 'b' && event.shiftKey) {
        event.preventDefault()
        handlersRef.current.onToggleOutline()
      } else if (event.key === ',') {
        event.preventDefault()
        handlersRef.current.onOpenSettings()
      } else if (key === 'e' && event.shiftKey) {
        event.preventDefault()
        handlersRef.current.onOpenExport()
      } else if (event.key === '=' || event.key === '+' || event.code === 'NumpadAdd') {
        event.preventDefault()
        handlersRef.current.onZoomIn()
      } else if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') {
        event.preventDefault()
        handlersRef.current.onZoomOut()
      } else if (event.key === '0' || event.code === 'Numpad0') {
        event.preventDefault()
        handlersRef.current.onZoomReset()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
