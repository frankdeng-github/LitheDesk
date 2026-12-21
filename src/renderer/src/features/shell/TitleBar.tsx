import { useEffect, useRef, useState } from 'react'
import {
  Download,
  Moon,
  PanelLeft,
  PanelRight,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Sun
} from 'lucide-react'
import type { OfflineGuardStats } from '@shared/ipc'
import type { SaveStatus } from '@shared/contracts/document'
import type { ResolvedTheme } from '@shared/theme'

interface TitleBarProps {
  fileName: string
  documentPath: string | null
  isDirty: boolean
  saveStatus: SaveStatus
  sidebarOpen: boolean
  outlineOpen: boolean
  resolvedTheme: ResolvedTheme
  offlineLock: boolean
  offlineStats: OfflineGuardStats | null
  onToggleSidebar: () => void
  onToggleOutline: () => void
  onToggleTheme: () => void
  onToggleOfflineLock: () => void
  onOpenSettings: () => void
  onOpenExport: () => void
  onSaveNow: () => void
  onRenameDocument: (newName: string) => void | Promise<void>
}

export function TitleBar({
  fileName,
  documentPath,
  isDirty,
  saveStatus,
  sidebarOpen,
  outlineOpen,
  resolvedTheme,
  offlineLock,
  offlineStats,
  onToggleSidebar,
  onToggleOutline,
  onToggleTheme,
  onToggleOfflineLock,
  onOpenSettings,
  onOpenExport,
  onSaveNow,
  onRenameDocument
}: TitleBarProps) {
  const [editing, setEditing] = useState(false)
  const [draftName, setDraftName] = useState(fileName)
  const inputRef = useRef<HTMLInputElement>(null)
  const canceledRef = useRef(false)

  useEffect(() => {
    if (!editing) {
      setDraftName(fileName)
    }
  }, [editing, fileName])

  useEffect(() => {
    if (!editing) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    const lower = draftName.toLowerCase()
    if (lower.endsWith('.md')) {
      input.setSelectionRange(0, draftName.length - 3)
    } else if (lower.endsWith('.markdown')) {
      input.setSelectionRange(0, draftName.length - 9)
    } else {
      input.select()
    }
  }, [editing])

  const startEditing = () => {
    canceledRef.current = false
    setDraftName(fileName)
    setEditing(true)
  }

  const cancelEditing = () => {
    canceledRef.current = true
    setDraftName(fileName)
    setEditing(false)
  }

  const commitEditing = () => {
    if (canceledRef.current) {
      canceledRef.current = false
      return
    }
    const trimmed = draftName.trim()
    setEditing(false)
    if (!trimmed || trimmed === fileName) {
      setDraftName(fileName)
      return
    }
    void onRenameDocument(trimmed)
  }

  const blockedCount = offlineStats?.blockedCount ?? 0
  const lockTooltip = offlineLock
    ? `纯离线安全锁已开启（已拦截 ${blockedCount} 次外网请求）`
    : `纯离线安全锁已关闭（历史拦截 ${blockedCount} 次）`

  const statusLabel =
    saveStatus === 'saving'
      ? '正在保存…'
      : !documentPath && saveStatus === 'draft-saved'
        ? '草稿已暂存'
        : !documentPath && !isDirty
          ? '空白草稿'
          : saveStatus === 'unsaved'
            ? !documentPath
              ? '未保存'
              : '待保存'
            : '已自动保存'

  const statusTooltip =
    !documentPath && saveStatus === 'draft-saved'
      ? '打字进度已自动暂存，重启不丢失；点击此处或按 Ctrl+S 保存为正式 .md 文件'
      : !documentPath && !isDirty
        ? '输入内容后会自动暂存进度；按 Ctrl+S 可存为正式文件'
        : saveStatus === 'unsaved'
          ? '点击立即保存 (Ctrl+S)'
          : saveStatus === 'saving'
            ? '正在写入本地磁盘…'
            : `内容已自动保存至 ${documentPath}`

  const statusClickable = !documentPath || saveStatus === 'unsaved'

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun
  const themeTooltip =
    resolvedTheme === 'dark' ? '当前深色，点击切换浅色' : '当前浅色，点击切换深色'

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <button
          type="button"
          className={`icon-btn ${sidebarOpen ? 'icon-btn--active' : ''}`}
          onClick={onToggleSidebar}
          title="切换侧边栏 (Ctrl+\)"
          aria-label="切换侧边栏"
        >
          <PanelLeft size={15} />
        </button>
      </div>

      <div className="titlebar-center">
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            className="doc-title-input"
            value={draftName}
            aria-label="重命名文档"
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitEditing}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitEditing()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                cancelEditing()
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="doc-title doc-title--editable"
            title={`${fileName}（点击重命名）`}
            onClick={startEditing}
          >
            {fileName}
          </button>
        )}
        {isDirty && saveStatus === 'unsaved' && (
          <span className="dirty-dot" title="有未保存更改" />
        )}
        {statusClickable ? (
          <button
            type="button"
            className={`status-pill status-pill--${saveStatus} status-pill--clickable`}
            title={statusTooltip}
            onClick={onSaveNow}
          >
            {statusLabel}
          </button>
        ) : (
          <span className={`status-pill status-pill--${saveStatus}`} title={statusTooltip}>
            {statusLabel}
          </span>
        )}
      </div>

      <div className="titlebar-right">
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenExport}
          title="导出 Word / PDF (Ctrl+Shift+E)"
          aria-label="导出文档"
        >
          <Download size={14} />
          <span>导出</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenSettings}
          title="AI 模型设置 (Ctrl+,)"
          aria-label="AI 模型设置"
        >
          <Sparkles size={14} />
          <span>模型</span>
        </button>

        <button
          type="button"
          className={`icon-btn ${offlineLock ? 'icon-btn--lock-on' : 'icon-btn--lock-off'}`}
          onClick={onToggleOfflineLock}
          title={lockTooltip}
          aria-label="切换纯离线安全锁"
        >
          {offlineLock ? <ShieldCheck size={14} /> : <ShieldOff size={14} />}
          <span>{offlineLock ? '离线锁' : '已解锁'}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={themeTooltip}
          aria-label="切换主题"
        >
          <ThemeIcon size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${outlineOpen ? 'icon-btn--active' : ''}`}
          onClick={onToggleOutline}
          title="切换右侧大纲"
          aria-label="切换右侧大纲"
        >
          <PanelRight size={15} />
        </button>
      </div>
    </header>
  )
}
