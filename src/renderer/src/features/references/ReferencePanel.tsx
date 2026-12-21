import { useCallback, useState, type DragEvent } from 'react'
import { AlertTriangle, FilePlus2, SquarePen, Trash2 } from 'lucide-react'
import type { ReferenceDocSummary, ReferenceFileKind } from '@shared/ipc'

interface ReferencePanelProps {
  references: ReferenceDocSummary[]
  busy: boolean
  fullHeight?: boolean
  onAddFiles: () => void
  onDropPaths: (paths: string[]) => void
  onToggle: (refId: string, enabled: boolean) => void
  onRemove: (refId: string) => void
  onOpenReference?: (filePath: string) => void
}

const SUPPORTED_EXTS = new Set(['.docx', '.pdf', '.txt', '.md'])

const KIND_LABELS: Record<ReferenceFileKind, string> = {
  docx: 'DOCX',
  pdf: 'PDF',
  txt: 'TXT',
  md: 'MD'
}

function formatCharCount(count: number): string {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}万字`
  }
  return `${count}字`
}

function isSupportedFilePath(filePath: string): boolean {
  const lower = filePath.toLowerCase()
  for (const ext of SUPPORTED_EXTS) {
    if (lower.endsWith(ext)) return true
  }
  return false
}

export function ReferencePanel({
  references,
  busy,
  fullHeight = false,
  onAddFiles,
  onDropPaths,
  onToggle,
  onRemove,
  onOpenReference
}: ReferencePanelProps) {
  const [dragging, setDragging] = useState(false)

  const enabledCount = references.filter((item) => item.enabled).length

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (!dragging) setDragging(true)
  }, [dragging])

  const handleDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
  }, [])

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      event.stopPropagation()
      setDragging(false)

      const files = Array.from(event.dataTransfer.files)
      const paths: string[] = []
      for (const file of files) {
        const resolved = window.litheDesk.getPathForFile(file)
        if (resolved && isSupportedFilePath(resolved)) {
          paths.push(resolved)
        }
      }
      if (paths.length > 0) {
        onDropPaths(paths)
      }
    },
    [onDropPaths]
  )

  return (
    <div
      className={`ref-panel ${fullHeight ? 'ref-panel--tab' : ''} ${dragging ? 'ref-panel--dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-label="本地参考资料"
    >
      <div className="ref-panel-header">
        <span className="ref-panel-title">
          参考资料
          {references.length > 0 && (
            <span className="ref-panel-count">
              {enabledCount}/{references.length}
            </span>
          )}
        </span>
        <button
          type="button"
          className="ref-add-btn"
          onClick={onAddFiles}
          disabled={busy}
          title="添加参考资料 (.docx / .pdf / .txt / .md)"
        >
          <FilePlus2 size={12} />
          <span>{busy ? '解析中' : '添加资料'}</span>
        </button>
      </div>

      {references.length === 0 ? (
        <div className="ref-empty">
          {dragging ? '松开以添加参考资料' : '点击「添加资料」或拖入 .docx / .pdf / .txt / .md'}
        </div>
      ) : (
        <ul className="ref-list">
          {references.map((item) => (
            <li
              key={item.id}
              className={`ref-item ${item.enabled ? '' : 'ref-item--disabled'}`}
            >
              <div className="ref-item-top">
                <label className="ref-item-check" title={item.path}>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(e) => onToggle(item.id, e.target.checked)}
                    disabled={busy}
                  />
                  <span className="ref-item-name">{item.fileName}</span>
                </label>
                <div className="ref-item-actions">
                  {onOpenReference && (item.kind === 'docx' || item.kind === 'md' || item.kind === 'txt') && (
                    <button
                      type="button"
                      className="ref-open-btn"
                      onClick={() => onOpenReference(item.path)}
                      disabled={busy}
                      title="在编辑区打开"
                      aria-label={`在编辑区打开 ${item.fileName}`}
                    >
                      <SquarePen size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="ref-remove-btn"
                    onClick={() => onRemove(item.id)}
                    disabled={busy}
                    title="移除参考资料"
                    aria-label={`移除 ${item.fileName}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              <div className="ref-item-meta">
                <span className={`ref-kind-badge ref-kind-badge--${item.kind}`}>
                  {KIND_LABELS[item.kind]}
                </span>
                <span>{formatCharCount(item.charCount)}</span>
                <span>{item.chunkCount}块</span>
                <span>{Math.round(item.parseDurationMs)}ms</span>
              </div>

              {item.isLikelyScannedPdf && (
                <div className="ref-warning" role="note">
                  <AlertTriangle size={12} className="ref-warning-icon" />
                  <span>
                    {item.warning || '疑似扫描版 PDF，提取文字极少，建议先做 OCR 处理。'}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
