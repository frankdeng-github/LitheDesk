import {
  Download,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Sun
} from 'lucide-react'
import type { OfflineGuardStats } from '@shared/ipc'
import type { SaveStatus } from '../hooks/useAutoSave'
import type { ThemeMode } from '../hooks/useTheme'

interface TitleBarProps {
  fileName: string
  isDirty: boolean
  saveStatus: SaveStatus
  sidebarOpen: boolean
  outlineOpen: boolean
  theme: ThemeMode
  offlineLock: boolean
  offlineStats: OfflineGuardStats | null
  onToggleSidebar: () => void
  onToggleOutline: () => void
  onCycleTheme: () => void
  onToggleOfflineLock: () => void
  onOpenSettings: () => void
  onOpenExport: () => void
}

const THEME_LABELS: Record<ThemeMode, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色'
}

export function TitleBar({
  fileName,
  isDirty,
  saveStatus,
  sidebarOpen,
  outlineOpen,
  theme,
  offlineLock,
  offlineStats,
  onToggleSidebar,
  onToggleOutline,
  onCycleTheme,
  onToggleOfflineLock,
  onOpenSettings,
  onOpenExport
}: TitleBarProps) {
  const blockedCount = offlineStats?.blockedCount ?? 0
  const lockTooltip = offlineLock
    ? `纯离线安全锁已开启（已拦截 ${blockedCount} 次外网请求）`
    : `纯离线安全锁已关闭（历史拦截 ${blockedCount} 次）`

  const statusLabel =
    saveStatus === 'saving' ? '正在保存' : saveStatus === 'unsaved' ? '未保存' : '已保存'

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor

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
        <span className="doc-title" title={fileName}>
          {fileName}
        </span>
        {isDirty && <span className="dirty-dot" title="有未保存更改" />}
        <span className={`status-pill status-pill--${saveStatus}`}>{statusLabel}</span>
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
          onClick={onCycleTheme}
          title={`主题：${THEME_LABELS[theme]}（点击切换）`}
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
