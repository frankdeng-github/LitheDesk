import { useEffect, useRef, useState } from 'react'
import { Download, FileText, X } from 'lucide-react'
import { EXPORT_TEMPLATES } from '@shared/export-templates'
import type {
  DetectedFontsInfo,
  ExportFontMode,
  ExportResult,
  ExportSettings,
  ExportTemplateId
} from '@shared/ipc'

interface ExportModalProps {
  open: boolean
  documentContent: string
  documentPath: string | null
  fileName: string
  exportSettings: ExportSettings | null
  onClose: () => void
  onError: (message: string) => void
}

const TEMPLATE_OPTIONS: ReadonlyArray<{ id: ExportTemplateId; shortLabel: string }> = [
  { id: 'official-gb9704', shortLabel: '公文简洁版（GB/T 9704）' },
  { id: 'modern-report', shortLabel: '现代报告版' }
]

export function ExportModal({
  open,
  documentContent,
  documentPath,
  fileName,
  exportSettings,
  onClose,
  onError
}: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [templateId, setTemplateId] = useState<ExportTemplateId>('official-gb9704')
  const [fontMode, setFontMode] = useState<ExportFontMode>('open-source')
  const [includePageNumbers, setIncludePageNumbers] = useState(true)
  const [fontInfo, setFontInfo] = useState<DetectedFontsInfo | null>(null)
  const [detectingFonts, setDetectingFonts] = useState(false)
  const [exporting, setExporting] = useState<'docx' | 'pdf' | null>(null)
  const [result, setResult] = useState<ExportResult | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setTemplateId(exportSettings?.defaultTemplateId ?? 'official-gb9704')
      setFontMode(exportSettings?.defaultFontMode ?? 'open-source')
      setIncludePageNumbers(exportSettings?.includePageNumbers ?? true)
      setResult(null)
      if (!dialog.open) dialog.showModal()

      setDetectingFonts(true)
      void window.litheDesk
        .detectExportFonts()
        .then(setFontInfo)
        .catch(() => setFontInfo(null))
        .finally(() => setDetectingFonts(false))
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open, exportSettings])

  const spec = EXPORT_TEMPLATES[templateId]
  const activeFonts = spec.fonts[fontMode]
  const baseTitle = fileName.replace(/\.(md|markdown|txt)$/i, '') || '未命名文档'

  const runExport = async (format: 'docx' | 'pdf') => {
    if (exporting) return
    setExporting(format)
    setResult(null)
    try {
      const options = {
        markdown: documentContent,
        title: baseTitle,
        documentPath,
        templateId,
        fontMode,
        includePageNumbers,
        suggestedFileName: `${baseTitle}.${format}`
      }
      const res =
        format === 'docx'
          ? await window.litheDesk.exportDocx(options)
          : await window.litheDesk.exportPdf(options)
      if (!res.canceled) {
        setResult(res)
        if (!res.ok) {
          onError(res.error || `导出 ${format.toUpperCase()} 失败。`)
        }
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : `导出 ${format.toUpperCase()} 失败。`)
    } finally {
      setExporting(null)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog export-dialog"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="settings-dialog-inner">
        <div className="settings-dialog-header">
          <h2 className="settings-dialog-title">导出文档</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭导出弹窗"
          >
            <X size={15} />
          </button>
        </div>

        <div className="settings-dialog-body">
          <div className="settings-field">
            <span className="settings-label">版式模板</span>
            <div className="settings-segmented" role="radiogroup" aria-label="版式模板">
              {TEMPLATE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={templateId === opt.id}
                  className={`settings-seg-btn ${templateId === opt.id ? 'settings-seg-btn--active' : ''}`}
                  onClick={() => setTemplateId(opt.id)}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
            <div className="export-spec-card">
              <div className="export-spec-desc">{spec.description}</div>
              <div className="export-spec-grid">
                <span>纸张：{spec.pageSize} ({spec.pageWidthMm}×{spec.pageHeightMm}mm)</span>
                <span>
                  页边距：上{spec.marginsMm.top} / 下{spec.marginsMm.bottom} / 左{spec.marginsMm.left} / 右{spec.marginsMm.right}mm
                </span>
                <span>正文：{spec.bodyFontSizePt}pt · 行距 {spec.lineSpacingPt}pt</span>
                <span>首行缩进：{spec.firstLineIndentChars > 0 ? `${spec.firstLineIndentChars} 字符` : '无'}</span>
                <span>标题字体：{activeFonts.title}</span>
                <span>正文字体：{activeFonts.body}</span>
              </div>
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">字体方案</span>
            <div className="settings-segmented" role="radiogroup" aria-label="字体方案">
              <button
                type="button"
                role="radio"
                aria-checked={fontMode === 'open-source'}
                className={`settings-seg-btn ${fontMode === 'open-source' ? 'settings-seg-btn--active' : ''}`}
                onClick={() => setFontMode('open-source')}
              >
                开源合规字体（默认）
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={fontMode === 'system-gb9704'}
                className={`settings-seg-btn ${fontMode === 'system-gb9704' ? 'settings-seg-btn--active' : ''}`}
                onClick={() => setFontMode('system-gb9704')}
              >
                本机国标公文字体
              </button>
            </div>

            {detectingFonts ? (
              <div className="export-font-hint">正在检测本机字体…</div>
            ) : fontInfo ? (
              <div className="export-font-status">
                <div className="export-font-row">
                  <span className="export-font-label">已检测国标字体：</span>
                  {fontInfo.matchedGbFonts.length > 0 ? (
                    <span className="export-font-chips">
                      {fontInfo.matchedGbFonts.map((f) => (
                        <span key={f} className="export-font-chip export-font-chip--ok">
                          {f}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="export-font-muted">未检测到</span>
                  )}
                </div>
                {fontInfo.missingGbFonts.length > 0 && (
                  <div className="export-font-row">
                    <span className="export-font-label">缺失国标字体：</span>
                    <span className="export-font-chips">
                      {fontInfo.missingGbFonts.map((f) => (
                        <span key={f} className="export-font-chip export-font-chip--miss">
                          {f}
                        </span>
                      ))}
                    </span>
                  </div>
                )}
                {fontMode === 'system-gb9704' && !fontInfo.hasGb9704Set && (
                  <div className="settings-notice">
                    本机国标公文字体不完整，导出时缺失字体将自动回退至开源字体或系统默认字体。
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <label className="ai-chat-toggle">
            <input
              type="checkbox"
              checked={includePageNumbers}
              onChange={(e) => setIncludePageNumbers(e.target.checked)}
            />
            <span>包含页码</span>
          </label>

          {result && (
            <div
              className={`settings-test-result ${result.ok ? 'settings-test-result--ok' : 'settings-test-result--err'}`}
            >
              {result.ok ? (
                <div className="export-result-body">
                  <div>
                    已导出 {result.format.toUpperCase()} · 耗时 {Math.round(result.durationMs)} ms
                  </div>
                  {result.outputPath && (
                    <div className="export-result-path" title={result.outputPath}>
                      {result.outputPath}
                    </div>
                  )}
                  {result.warning && <div className="export-result-warn">{result.warning}</div>}
                </div>
              ) : (
                <div>导出失败：{result.error || '请检查写入权限或磁盘空间。'}</div>
              )}
            </div>
          )}
        </div>

        <div className="settings-dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            关闭
          </button>
          <div className="settings-dialog-footer-right">
            <button
              type="button"
              className="btn-secondary"
              disabled={exporting !== null}
              onClick={() => void runExport('docx')}
            >
              <FileText size={13} />
              <span>{exporting === 'docx' ? '导出中…' : '导出 Word (.docx)'}</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={exporting !== null}
              onClick={() => void runExport('pdf')}
            >
              <Download size={13} />
              <span>{exporting === 'pdf' ? '导出中…' : '导出 PDF (.pdf)'}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
