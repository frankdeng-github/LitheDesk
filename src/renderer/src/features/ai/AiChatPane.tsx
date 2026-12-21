import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Editor } from '@tiptap/react'
import {
  ArrowDownToLine,
  Copy,
  Send,
  Settings,
  Square,
  Trash2
} from 'lucide-react'
import { buildChatMessages } from '@shared/ai-prompts'
import type {
  AiChatMessage,
  AiModelContextInfo,
  AiProbeResult,
  AiSettings,
  ReferenceDocSummary,
  RetrievedExcerpt
} from '@shared/ipc'
import {
  CONTEXT_WINDOW_PRESETS,
  computeContextBudget,
  formatTokenCount,
  resolveEffectiveContextBudget
} from '@shared/token-budget'

interface AiChatPaneProps {
  editor: Editor | null
  documentContent: string
  aiSettings: AiSettings | null
  modelContextInfo: AiModelContextInfo | null
  references: ReferenceDocSummary[]
  onOpenSettings: () => void
  onQuickChangeContextWindow: (tokens: number | null) => void
  onError: (message: string) => void
}

const QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: '提炼大纲', prompt: '请根据当前文档内容，提炼清晰的多级结构化大纲。' },
  { label: '生成摘要', prompt: '请为当前文档生成一段 150 字以内的核心摘要。' },
  {
    label: '公文规范体检',
    prompt: '请从用词严谨性、结构完整性、标点规范与错别字角度，对当前文档进行公文规范体检并给出具体修改建议。'
  },
  { label: '梳理要点', prompt: '请梳理当前文档的关键结论与行动要点，以要点列表形式输出。' }
]

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function AiChatPane({
  editor,
  documentContent,
  aiSettings,
  modelContextInfo,
  references,
  onOpenSettings,
  onQuickChangeContextWindow,
  onError
}: AiChatPaneProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [citationsByMsgId, setCitationsByMsgId] = useState<Record<string, RetrievedExcerpt[]>>({})
  const [input, setInput] = useState('')
  const [includeDoc, setIncludeDoc] = useState(true)
  const [streaming, setStreaming] = useState(false)
  const [streamingText, setStreamingText] = useState('')
  const [probeInfo, setProbeInfo] = useState<AiProbeResult | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const activeRequestIdRef = useRef<string | null>(null)
  const pendingCitationsRef = useRef<RetrievedExcerpt[]>([])
  const streamingTextRef = useRef('')
  const listEndRef = useRef<HTMLDivElement>(null)
  const probedRef = useRef(false)

  streamingTextRef.current = streamingText

  // Lazy probe Ollama once on mount
  useEffect(() => {
    if (probedRef.current) return
    probedRef.current = true
    if (!aiSettings || aiSettings.provider === 'ollama') {
      void window.litheDesk
        .probeOllama(aiSettings?.ollamaBaseUrl)
        .then(setProbeInfo)
        .catch(() => {})
    }
  }, [aiSettings])

  // Subscribe to stream events
  useEffect(() => {
    return window.litheDesk.onAiStreamEvent((event) => {
      if (!activeRequestIdRef.current || event.requestId !== activeRequestIdRef.current) {
        return
      }
      if (event.kind === 'delta') {
        if (event.delta) {
          setStreamingText((prev) => prev + event.delta)
        } else if (event.fullText !== undefined) {
          setStreamingText(event.fullText)
        }
      } else if (event.kind === 'done') {
        const finalText = event.fullText ?? streamingTextRef.current
        const citations = pendingCitationsRef.current
        pendingCitationsRef.current = []
        if (finalText.trim()) {
          const assistantId = createId('assistant')
          setMessages((prev) => [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              content: finalText,
              createdAtMs: Date.now()
            }
          ])
          if (citations.length > 0) {
            setCitationsByMsgId((prev) => ({ ...prev, [assistantId]: citations }))
          }
        }
        setStreaming(false)
        setStreamingText('')
        activeRequestIdRef.current = null
      } else if (event.kind === 'aborted') {
        const partial = streamingTextRef.current
        const citations = pendingCitationsRef.current
        pendingCitationsRef.current = []
        if (partial.trim()) {
          const assistantId = createId('assistant')
          setMessages((prev) => [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              content: `${partial}\n（已停止生成）`,
              createdAtMs: Date.now()
            }
          ])
          if (citations.length > 0) {
            setCitationsByMsgId((prev) => ({ ...prev, [assistantId]: citations }))
          }
        }
        setStreaming(false)
        setStreamingText('')
        activeRequestIdRef.current = null
      } else if (event.kind === 'error') {
        pendingCitationsRef.current = []
        setMessages((prev) => [
          ...prev,
          {
            id: createId('assistant'),
            role: 'assistant',
            content: `生成失败：${event.error || '无法连接模型服务，请检查模型设置。'}`,
            createdAtMs: Date.now()
          }
        ])
        setStreaming(false)
        setStreamingText('')
        activeRequestIdRef.current = null
      }
    })
  }, [])

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, streamingText])

  const resolvedBudget = resolveEffectiveContextBudget(aiSettings, modelContextInfo?.detectedTokens)
  const maxChars = resolvedBudget.maxChars
  const docChars = includeDoc ? documentContent.length : 0
  const enabledRefs = references.filter((item) => item.enabled)
  const refChars = enabledRefs.reduce((sum, item) => sum + item.charCount, 0)
  const budget = computeContextBudget({ docChars, refChars, maxContextChars: maxChars })
  const budgetPercent = Math.min(100, Math.round(budget.usageRatio * 100))
  const refBudgetChars = Math.max(4000, Math.floor(maxChars * 0.6))
  const currentPresetValue =
    aiSettings?.contextWindowTokens === null || aiSettings?.contextWindowTokens === undefined
      ? 'auto'
      : CONTEXT_WINDOW_PRESETS.some((p) => p.value === aiSettings.contextWindowTokens)
        ? String(aiSettings.contextWindowTokens)
        : 'custom'

  const statusLabel = (() => {
    if (!aiSettings) return '未连接模型'
    if (aiSettings.provider === 'ollama') {
      if (probeInfo && !probeInfo.reachable) return 'Ollama 未连接'
      if (aiSettings.model.trim()) return `Ollama · ${aiSettings.model}`
      return 'Ollama · 未选模型'
    }
    if (aiSettings.model.trim()) return `兼容端点 · ${aiSettings.model}`
    return '未连接模型'
  })()

  const sendPrompt = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || streaming) return

      if (!aiSettings || !aiSettings.model.trim()) {
        onError('请先在模型设置中选择或配置可用模型。')
        onOpenSettings()
        return
      }

      const userMessage: AiChatMessage = {
        id: createId('user'),
        role: 'user',
        content: trimmed,
        createdAtMs: Date.now()
      }

      setMessages((prev) => [...prev, userMessage])
      setInput('')
      setStreaming(true)
      setStreamingText('')

      let retrievedExcerpts: RetrievedExcerpt[] = []
      if (enabledRefs.length > 0) {
        try {
          const retrieval = await window.litheDesk.retrieveReferences(trimmed, refBudgetChars)
          retrievedExcerpts = retrieval.excerpts
        } catch (err) {
          onError(err instanceof Error ? err.message : '检索参考资料失败，已忽略参考资料继续对话。')
        }
      }
      pendingCitationsRef.current = retrievedExcerpts

      const built = buildChatMessages(
        messages,
        trimmed,
        includeDoc ? documentContent : '',
        maxChars,
        retrievedExcerpts
      )

      const requestId = createId('chat')
      activeRequestIdRef.current = requestId

      try {
        await window.litheDesk.startAiStream({
          requestId,
          mode: 'chat',
          messages: built.messages
        })
      } catch (err) {
        if (activeRequestIdRef.current === requestId) {
          activeRequestIdRef.current = null
          pendingCitationsRef.current = []
          setStreaming(false)
          setStreamingText('')
          onError(err instanceof Error ? err.message : '启动对话失败，请检查模型设置。')
        }
      }
    },
    [
      aiSettings,
      documentContent,
      enabledRefs.length,
      includeDoc,
      maxChars,
      messages,
      onError,
      onOpenSettings,
      refBudgetChars,
      streaming
    ]
  )

  const handleStop = useCallback(() => {
    const reqId = activeRequestIdRef.current
    if (!reqId) return
    void window.litheDesk.abortAiStream(reqId).catch(() => {})
  }, [])

  const handleClear = useCallback(() => {
    const reqId = activeRequestIdRef.current
    if (reqId) {
      activeRequestIdRef.current = null
      void window.litheDesk.abortAiStream(reqId).catch(() => {})
    }
    pendingCitationsRef.current = []
    setStreaming(false)
    setStreamingText('')
    setMessages([])
    setCitationsByMsgId({})
  }, [])

  const handleInsertAtCursor = useCallback(
    (content: string) => {
      if (!editor) return
      editor.chain().focus().insertContent(content).run()
    },
    [editor]
  )

  const handleCopy = useCallback(
    async (id: string, content: string) => {
      try {
        await navigator.clipboard.writeText(content)
        setCopiedId(id)
        window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500)
      } catch {
        onError('复制失败，请手动选中复制。')
      }
    },
    [onError]
  )

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void sendPrompt(input)
  }

  return (
    <div className="ai-chat-pane">
      <div className="ai-chat-status">
        <span className="ai-chat-model" title={statusLabel}>
          {statusLabel}
        </span>
        <div className="ai-chat-status-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            title="打开模型设置 (Ctrl+,)"
            aria-label="打开模型设置"
          >
            <Settings size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleClear}
            disabled={messages.length === 0 && !streaming}
            title="清空对话"
            aria-label="清空对话"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="ai-chat-messages">
        {messages.length === 0 && !streaming ? (
          <div className="ai-chat-empty">
            向本地写作助手提问，或点击下方快捷指令分析当前文档。
          </div>
        ) : (
          messages.map((msg) => {
            const citations = msg.role === 'assistant' ? (citationsByMsgId[msg.id] ?? []) : []
            return (
              <div key={msg.id} className={`ai-chat-msg ai-chat-msg--${msg.role}`}>
                <div className="ai-chat-msg-text">{msg.content}</div>
                {citations.length > 0 && (
                  <details className="ai-citations">
                    <summary className="ai-citations-summary">
                      本次引用来源（{citations.length}）
                    </summary>
                    <ul className="ai-citations-list">
                      {citations.map((item) => (
                        <li key={item.chunkId} className="ai-citations-item">
                          <span className="ai-citations-name" title={item.fileName}>
                            {item.fileName}
                          </span>
                          {item.pageOrSection && (
                            <span className="ai-citations-loc">{item.pageOrSection}</span>
                          )}
                          <span
                            className={`ai-citations-mode ai-citations-mode--${item.mode}`}
                          >
                            {item.mode === 'direct' ? '直喂' : 'BM25'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {msg.role === 'assistant' && (
                  <div className="ai-chat-msg-actions">
                    <button
                      type="button"
                      className="ai-chat-action-btn"
                      onClick={() => handleInsertAtCursor(msg.content)}
                      title="插入光标处（支持 Ctrl+Z 撤销）"
                    >
                      <ArrowDownToLine size={12} />
                      <span>插入光标处</span>
                    </button>
                    <button
                      type="button"
                      className="ai-chat-action-btn"
                      onClick={() => void handleCopy(msg.id, msg.content)}
                      title="复制回复"
                    >
                      <Copy size={12} />
                      <span>{copiedId === msg.id ? '已复制' : '复制'}</span>
                    </button>
                  </div>
                )}
              </div>
            )
          })
        )}

        {streaming && (
          <div className="ai-chat-msg ai-chat-msg--assistant">
            <div className="ai-chat-msg-text">{streamingText || '正在思考…'}</div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      <div className="ai-chat-dock">
        <div className="ai-chat-chips">
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="ai-chat-chip"
              onClick={() => void sendPrompt(item.prompt)}
              disabled={streaming}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="ai-chat-context-row">
          <label className="ai-chat-toggle">
            <input
              type="checkbox"
              checked={includeDoc}
              onChange={(e) => setIncludeDoc(e.target.checked)}
            />
            <span>附带当前文档全文</span>
          </label>
          <span
            className={`ai-chat-budget ai-chat-budget--${budget.level}`}
            title={`正文 ${budget.docChars} 字 + 参考资料 ${budget.refChars} 字 / 当前上限 ${formatTokenCount(resolvedBudget.tokens)} tok（约 ${resolvedBudget.maxChars} 字）${resolvedBudget.cappedForLocalVram ? ' · 本机 Ollama 自动保护封顶 32K' : ''}`}
          >
            ~{formatTokenCount(budget.estimatedTokens)}/
            <select
              className="ai-chat-budget-select"
              aria-label="切换上下文窗口上限"
              value={currentPresetValue}
              onChange={(e) => {
                const v = e.target.value
                if (v === 'auto') {
                  onQuickChangeContextWindow(null)
                } else if (v === 'settings') {
                  onOpenSettings()
                } else if (v !== 'custom') {
                  onQuickChangeContextWindow(Number(v))
                }
              }}
            >
              <option value="auto">
                {formatTokenCount(resolvedBudget.tokens)} tok（自动）
              </option>
              {CONTEXT_WINDOW_PRESETS.filter((p) => p.value !== null).map((preset) => (
                <option key={String(preset.value)} value={String(preset.value)}>
                  {preset.label} tok
                </option>
              ))}
              {currentPresetValue === 'custom' && (
                <option value="custom">
                  {formatTokenCount(resolvedBudget.tokens)} tok（自定义）
                </option>
              )}
              <option value="settings">更多设置…</option>
            </select>
          </span>
        </div>

        <div className="ai-budget-wrap" aria-label="上下文与 Token 预算">
          <div className="ai-budget-track">
            <div
              className={`ai-budget-fill ai-budget-fill--${budget.level}`}
              style={{ width: `${budgetPercent}%` }}
            />
          </div>
          <div className="ai-budget-caption">
            <span>
              正文 {budget.docChars} 字 · 资料 {budget.refChars} 字
              {enabledRefs.length > 0 ? `（${enabledRefs.length}份）` : ''}
            </span>
            {budget.level === 'overflow' && (
              <span className="ai-budget-warn-text">
                超限将智能保留头尾并召回
              </span>
            )}
          </div>
        </div>

        <form className="ai-chat-composer" onSubmit={handleSubmit}>
          <textarea
            className="ai-chat-textarea"
            rows={2}
            placeholder="输入问题，Enter 发送，Shift+Enter 换行…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendPrompt(input)
              }
            }}
          />
          <div className="ai-chat-composer-bar">
            {streaming ? (
              <button type="button" className="btn-secondary" onClick={handleStop}>
                <Square size={12} />
                <span>停止生成</span>
              </button>
            ) : (
              <button type="submit" className="btn-primary" disabled={!input.trim()}>
                <Send size={12} />
                <span>发送</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
