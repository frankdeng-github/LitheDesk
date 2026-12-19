import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Editor } from '@tiptap/react'
import {
  Check,
  Copy,
  CornerDownLeft,
  RotateCcw,
  Settings,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import {
  buildRewriteMessages,
  normalizeFormalParagraphIndent,
  REWRITE_PRESETS
} from '@shared/ai-prompts'
import type { AiRewriteAction, AiSettings } from '@shared/ipc'
import { computeChineseDiff } from '@shared/text-diff'

interface SelectionAiPopoverProps {
  editor: Editor | null
  aiSettings: AiSettings | null
  onOpenSettings: () => void
  onError: (message: string) => void
}

interface SelectionSnapshot {
  from: number
  to: number
  originalText: string
  top: number
  left: number
}

type PreviewMode = 'diff' | 'preview'
type StreamState = 'idle' | 'streaming' | 'done' | 'aborted' | 'error'

function createRequestId(): string {
  return `rewrite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function SelectionAiPopover({
  editor,
  aiSettings,
  onOpenSettings,
  onError
}: SelectionAiPopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const activeRequestIdRef = useRef<string | null>(null)
  const lockedRef = useRef(false)

  const [snapshot, setSnapshot] = useState<SelectionSnapshot | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [customInstruction, setCustomInstruction] = useState('')
  const [lastAction, setLastAction] = useState<AiRewriteAction | null>(null)
  const [lastCustomInstruction, setLastCustomInstruction] = useState<string>('')
  const [streamState, setStreamState] = useState<StreamState>('idle')
  const [revisedText, setRevisedText] = useState('')
  const [streamError, setStreamError] = useState<string | null>(null)
  const [previewMode, setPreviewMode] = useState<PreviewMode>('diff')
  const [copied, setCopied] = useState(false)

  lockedRef.current = expanded || streamState === 'streaming'

  const resetAll = useCallback(() => {
    const reqId = activeRequestIdRef.current
    if (reqId) {
      activeRequestIdRef.current = null
      void window.litheDesk.abortAiStream(reqId).catch(() => {})
    }
    setSnapshot(null)
    setExpanded(false)
    setCustomInstruction('')
    setLastAction(null)
    setLastCustomInstruction('')
    setStreamState('idle')
    setRevisedText('')
    setStreamError(null)
    setPreviewMode('diff')
    setCopied(false)
  }, [])

  // Subscribe to AI stream events
  useEffect(() => {
    return window.litheDesk.onAiStreamEvent((event) => {
      if (!activeRequestIdRef.current || event.requestId !== activeRequestIdRef.current) {
        return
      }
      if (event.kind === 'delta') {
        if (event.delta) {
          setRevisedText((prev) => prev + event.delta)
        } else if (event.fullText !== undefined) {
          setRevisedText(event.fullText)
        }
      } else if (event.kind === 'done') {
        if (event.fullText !== undefined) {
          setRevisedText(event.fullText)
        }
        setStreamState('done')
        activeRequestIdRef.current = null
      } else if (event.kind === 'aborted') {
        setStreamState('aborted')
        activeRequestIdRef.current = null
      } else if (event.kind === 'error') {
        setStreamError(event.error || '生成失败，请检查模型连接。')
        setStreamState('error')
        activeRequestIdRef.current = null
      }
    })
  }, [])

  // Track TipTap selectionUpdate
  useEffect(() => {
    if (!editor) return

    const updateFromSelection = () => {
      if (lockedRef.current) return
      const { from, to, empty } = editor.state.selection
      if (empty) {
        setSnapshot(null)
        return
      }
      const text = editor.state.doc.textBetween(from, to, '\n')
      if (text.trim().length < 2) {
        setSnapshot(null)
        return
      }
      try {
        const start = editor.view.coordsAtPos(from)
        const end = editor.view.coordsAtPos(to)
        const rawTop = Math.max(start.bottom, end.bottom) + 8
        const rawLeft = Math.min(start.left, end.left)
        const clampedLeft = Math.max(12, Math.min(rawLeft, window.innerWidth - 460))
        const clampedTop = Math.max(52, Math.min(rawTop, window.innerHeight - 120))
        setSnapshot({
          from,
          to,
          originalText: text,
          top: clampedTop,
          left: clampedLeft
        })
      } catch {
        setSnapshot(null)
      }
    }

    editor.on('selectionUpdate', updateFromSelection)
    return () => {
      editor.off('selectionUpdate', updateFromSelection)
    }
  }, [editor])

  // Close on Escape or click outside (only when not streaming)
  useEffect(() => {
    if (!snapshot) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resetAll()
      }
    }

    const onMouseDown = (event: MouseEvent) => {
      if (streamState === 'streaming') return
      const target = event.target
      if (target instanceof Node && containerRef.current?.contains(target)) {
        return
      }
      if (editor && target instanceof Node && editor.view.dom.contains(target) && !expanded) {
        return
      }
      resetAll()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mousedown', onMouseDown)
    }
  }, [editor, expanded, resetAll, snapshot, streamState])

  const startRewrite = useCallback(
    async (action: AiRewriteAction, custom?: string) => {
      if (!snapshot) return
      const prevId = activeRequestIdRef.current
      if (prevId) {
        activeRequestIdRef.current = null
        void window.litheDesk.abortAiStream(prevId).catch(() => {})
      }

      setExpanded(true)
      setLastAction(action)
      setLastCustomInstruction(custom ?? '')
      setRevisedText('')
      setStreamError(null)
      setCopied(false)

      if (!aiSettings || !aiSettings.model.trim()) {
        setStreamState('error')
        setStreamError('尚未配置可用模型，请先打开模型设置连接本机 Ollama 或兼容端点。')
        return
      }

      const requestId = createRequestId()
      activeRequestIdRef.current = requestId
      setStreamState('streaming')

      const messages = buildRewriteMessages(action, snapshot.originalText, custom)
      try {
        await window.litheDesk.startAiStream({
          requestId,
          mode: 'rewrite',
          messages
        })
      } catch (err) {
        if (activeRequestIdRef.current === requestId) {
          activeRequestIdRef.current = null
          setStreamState('error')
          setStreamError(err instanceof Error ? err.message : '无法启动 AI 生成，请检查模型设置。')
        }
      }
    },
    [aiSettings, snapshot]
  )

  const handleStop = useCallback(() => {
    const reqId = activeRequestIdRef.current
    if (!reqId) return
    activeRequestIdRef.current = null
    setStreamState('aborted')
    void window.litheDesk.abortAiStream(reqId).catch(() => {})
  }, [])

  const handleReplace = useCallback(() => {
    if (!editor || !snapshot || !revisedText) return
    const effectiveText =
      lastAction === 'formal' ? normalizeFormalParagraphIndent(revisedText) : revisedText
    const lines = effectiveText.replace(/\r\n/g, '\n').split('\n')
    if (lines.length > 1) {
      const nodes = lines
        .filter((line, idx) => line.length > 0 || (idx > 0 && idx < lines.length - 1))
        .map((line) =>
          line.length > 0
            ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
            : { type: 'paragraph' }
        )
      editor
        .chain()
        .focus()
        .insertContentAt({ from: snapshot.from, to: snapshot.to }, nodes)
        .run()
    } else {
      editor
        .chain()
        .focus()
        .insertContentAt({ from: snapshot.from, to: snapshot.to }, effectiveText)
        .run()
    }
    resetAll()
  }, [editor, lastAction, resetAll, revisedText, snapshot])

  const handleInsertBelow = useCallback(() => {
    if (!editor || !snapshot || !revisedText) return
    editor
      .chain()
      .focus()
      .insertContentAt(snapshot.to, `\n\n${revisedText}`)
      .run()
    resetAll()
  }, [editor, resetAll, revisedText, snapshot])

  const handleCopy = useCallback(async () => {
    if (!revisedText) return
    try {
      await navigator.clipboard.writeText(revisedText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      onError('复制失败，请手动选中复制。')
    }
  }, [onError, revisedText])

  const handleRetry = useCallback(() => {
    if (!lastAction) return
    void startRewrite(lastAction, lastCustomInstruction)
  }, [lastAction, lastCustomInstruction, startRewrite])

  const handleCustomSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = customInstruction.trim()
    if (!trimmed) return
    void startRewrite('custom', trimmed)
  }

  const diffSegments = useMemo(() => {
    if (!snapshot) return []
    return computeChineseDiff(snapshot.originalText, revisedText)
  }, [revisedText, snapshot])

  if (!snapshot) return null

  const cardTop = Math.min(snapshot.top, window.innerHeight - (expanded ? 340 : 110))
  const cardLeft = Math.max(12, Math.min(snapshot.left, window.innerWidth - (expanded ? 500 : 460)))

  return (
    <div
      ref={containerRef}
      className={`selection-ai-popover ${expanded ? 'selection-ai-popover--expanded' : ''}`}
      style={{ top: `${Math.max(48, cardTop)}px`, left: `${cardLeft}px` }}
      role="dialog"
      aria-label="选区 AI 改写"
    >
      <div className="selection-ai-bar">
        <span className="selection-ai-badge" aria-hidden="true">
          <Sparkles size={13} />
        </span>
        {REWRITE_PRESETS.map((preset) => (
          <button
            key={preset.action}
            type="button"
            className={`selection-ai-chip ${lastAction === preset.action && expanded ? 'selection-ai-chip--active' : ''}`}
            onClick={() => void startRewrite(preset.action)}
            disabled={streamState === 'streaming'}
            title={preset.description}
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          className="selection-ai-close"
          onClick={resetAll}
          title="关闭 (Esc)"
          aria-label="关闭"
        >
          <X size={14} />
        </button>
      </div>

      <form className="selection-ai-custom" onSubmit={handleCustomSubmit}>
        <input
          type="text"
          className="selection-ai-input"
          placeholder="输入自定义改写指令，回车执行…"
          value={customInstruction}
          onChange={(e) => setCustomInstruction(e.target.value)}
          disabled={streamState === 'streaming'}
        />
        <button
          type="submit"
          className="selection-ai-send"
          disabled={streamState === 'streaming' || !customInstruction.trim()}
          title="执行指令"
        >
          <CornerDownLeft size={13} />
        </button>
      </form>

      {expanded && (
        <div className="selection-ai-panel">
          <div className="selection-ai-panel-header">
            <div className="selection-ai-tabs" role="tablist" aria-label="预览模式">
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'diff'}
                className={`selection-ai-tab ${previewMode === 'diff' ? 'selection-ai-tab--active' : ''}`}
                onClick={() => setPreviewMode('diff')}
              >
                差异对比
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'preview'}
                className={`selection-ai-tab ${previewMode === 'preview' ? 'selection-ai-tab--active' : ''}`}
                onClick={() => setPreviewMode('preview')}
              >
                纯预览
              </button>
            </div>
            <span className="selection-ai-state">
              {streamState === 'streaming'
                ? '正在生成…'
                : streamState === 'done'
                  ? '已完成'
                  : streamState === 'aborted'
                    ? '已停止'
                    : streamState === 'error'
                      ? '未就绪'
                      : ''}
            </span>
          </div>

          <div className="selection-ai-body">
            {streamState === 'error' && streamError ? (
              <div className="selection-ai-error">
                <p>{streamError}</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onOpenSettings()
                  }}
                >
                  <Settings size={13} />
                  <span>打开模型设置</span>
                </button>
              </div>
            ) : previewMode === 'diff' ? (
              <div className="diff-view">
                {diffSegments.length === 0 ? (
                  <span className="diff-placeholder">等待模型输出…</span>
                ) : (
                  diffSegments.map((seg, idx) => (
                    <span
                      key={idx}
                      className={
                        seg.type === 'delete'
                          ? 'diff-del'
                          : seg.type === 'insert'
                            ? 'diff-ins'
                            : 'diff-eq'
                      }
                    >
                      {seg.text}
                    </span>
                  ))
                )}
              </div>
            ) : (
              <div className="preview-view">
                {revisedText || <span className="diff-placeholder">等待模型输出…</span>}
              </div>
            )}
          </div>

          <div className="selection-ai-footer">
            {streamState === 'streaming' ? (
              <button type="button" className="btn-secondary" onClick={handleStop}>
                <Square size={12} />
                <span>停止生成</span>
              </button>
            ) : (
              <>
                <div className="selection-ai-footer-left">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleReplace}
                    disabled={!revisedText}
                  >
                    <Check size={13} />
                    <span>替换原文</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleInsertBelow}
                    disabled={!revisedText}
                  >
                    插入下方
                  </button>
                </div>
                <div className="selection-ai-footer-right">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleCopy()}
                    disabled={!revisedText}
                    title="复制结果"
                  >
                    <Copy size={13} />
                    <span>{copied ? '已复制' : '复制'}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleRetry}
                    disabled={!lastAction}
                    title="重试"
                  >
                    <RotateCcw size={13} />
                    <span>重试</span>
                  </button>
                  <button type="button" className="icon-btn" onClick={resetAll} title="关闭 (Esc)">
                    关闭
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
