import { Minus, Plus } from 'lucide-react'
import {
  EDITOR_ZOOM_PRESETS,
  MAX_EDITOR_ZOOM,
  MIN_EDITOR_ZOOM,
  snapEditorZoomSlider
} from '@shared/editor-zoom'
import { formatDurationMs } from '@shared/metrics'
import type { DocumentStats } from '@shared/word-count'

interface StatusBarProps {
  stats: DocumentStats
  documentPath: string | null
  coldStartMs: number | null
  lastSaveMs: number | null
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomChange: (nextZoom: number) => void
  onZoomReset: () => void
}

export function StatusBar({
  stats,
  documentPath,
  coldStartMs,
  lastSaveMs,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomChange,
  onZoomReset
}: StatusBarProps) {
  const isPreset = (EDITOR_ZOOM_PRESETS as readonly number[]).includes(zoom)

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
        <span className="statusbar-sep" aria-hidden="true" />
        <div className="statusbar-zoom" role="group" aria-label="文档缩放">
          <button
            type="button"
            className="statusbar-zoom-btn"
            onClick={onZoomOut}
            disabled={zoom <= MIN_EDITOR_ZOOM}
            title="缩小 (Ctrl+-)"
            aria-label="缩小文档"
          >
            <Minus size={12} />
          </button>
          <input
            type="range"
            className="statusbar-zoom-slider"
            min={MIN_EDITOR_ZOOM}
            max={MAX_EDITOR_ZOOM}
            step={1}
            value={zoom}
            aria-label="文档缩放比例"
            title="拖动调整缩放比例（100% 处自动吸附）"
            onChange={(e) => onZoomChange(snapEditorZoomSlider(Number(e.target.value)))}
          />
          <button
            type="button"
            className="statusbar-zoom-btn"
            onClick={onZoomIn}
            disabled={zoom >= MAX_EDITOR_ZOOM}
            title="放大 (Ctrl+=)"
            aria-label="放大文档"
          >
            <Plus size={12} />
          </button>
          <select
            className="statusbar-zoom-select"
            aria-label="选择缩放比例"
            title="选择缩放比例（Ctrl+0 重置为 100%）"
            value={String(zoom)}
            onChange={(e) => {
              const next = Number(e.target.value)
              if (next === 100) onZoomReset()
              else onZoomChange(next)
            }}
          >
            {!isPreset && <option value={String(zoom)}>{zoom}%</option>}
            {EDITOR_ZOOM_PRESETS.map((preset) => (
              <option key={preset} value={String(preset)}>
                {preset}%
              </option>
            ))}
          </select>
        </div>
      </div>
    </footer>
  )
}
