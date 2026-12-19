import { formatDurationMs } from '@shared/metrics'
import type { DocumentStats } from '@shared/word-count'

interface StatusBarProps {
  stats: DocumentStats
  documentPath: string | null
  coldStartMs: number | null
  lastSaveMs: number | null
}

export function StatusBar({
  stats,
  documentPath,
  coldStartMs,
  lastSaveMs
}: StatusBarProps) {
  return (
    <footer className="statusbar">
      <div className="statusbar-group">
        <span>中文 {stats.cjkChars} 字</span>
        <span>总计 {stats.totalWords} 词</span>
        <span>约 {stats.estimatedReadMinutes} 分钟阅读</span>
      </div>

      <div className="statusbar-group">
        <span className="statusbar-path" title={documentPath ?? '未命名草稿'}>
          {documentPath ?? '未命名草稿'}
        </span>
        {coldStartMs !== null && <span>启动 {formatDurationMs(coldStartMs)}</span>}
        {lastSaveMs !== null && <span>上次保存 {formatDurationMs(lastSaveMs)}</span>}
      </div>
    </footer>
  )
}
