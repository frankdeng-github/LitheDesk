import type { PendingDocxSource } from './useDocumentSession'

interface DocxPreviewBannerProps {
  pendingDocxSource: PendingDocxSource
  onOpenExisting: (path: string) => void
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

export function DocxPreviewBanner({
  pendingDocxSource,
  onOpenExisting
}: DocxPreviewBannerProps) {
  return (
    <div className="docx-preview-banner" role="status">
      <span>
        {pendingDocxSource.existingSiblingMarkdownPath
          ? `当前为 Word 预览（原文件只读）。同目录已存在「${getBaseName(pendingDocxSource.existingSiblingMarkdownPath)}」，修改将自动另存为「${getBaseName(pendingDocxSource.suggestedMarkdownPath)}」。`
          : `当前为 Word 预览（原文件只读），首次编辑将自动转换为「${getBaseName(pendingDocxSource.suggestedMarkdownPath)}」并保留原 .docx。`}
      </span>
      {pendingDocxSource.existingSiblingMarkdownPath && (
        <button
          type="button"
          className="docx-preview-banner-btn"
          onClick={() => onOpenExisting(pendingDocxSource.existingSiblingMarkdownPath!)}
        >
          打开已有 {getBaseName(pendingDocxSource.existingSiblingMarkdownPath)}
        </button>
      )}
    </div>
  )
}
