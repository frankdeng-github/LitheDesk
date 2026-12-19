import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { Eye, EyeOff, RefreshCw, X } from 'lucide-react'
import { describeWritingStyle } from '@shared/ai-prompts'
import type {
  AiModelInfo,
  AiProbeResult,
  AiProviderMode,
  AiSettings,
  UpdateSettings
} from '@shared/ipc'

interface AiSettingsModalProps {
  open: boolean
  aiSettings: AiSettings | null
  offlineLock: boolean
  appVersion?: string
  updateSettings?: UpdateSettings | null
  onToggleAutoCheckUpdates?: (enabled: boolean) => void
  onCheckUpdates?: () => void
  onClose: () => void
  onSave: (next: AiSettings) => Promise<void>
  onOpenOnboarding?: () => void
}

const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'ollama',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  openaiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'qwen2.5:7b',
  temperature: 0.3,
  maxDocumentContextChars: 12000
}

function isLoopbackUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    const host = parsed.hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

export function AiSettingsModal({
  open,
  aiSettings,
  offlineLock,
  appVersion,
  updateSettings,
  onToggleAutoCheckUpdates,
  onCheckUpdates,
  onClose,
  onSave,
  onOpenOnboarding
}: AiSettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<AiSettings>(aiSettings ?? DEFAULT_AI_SETTINGS)
  const [models, setModels] = useState<AiModelInfo[]>([])
  const [showKey, setShowKey] = useState(false)
  const [probing, setProbing] = useState(false)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [probeResult, setProbeResult] = useState<AiProbeResult | null>(null)
  const [testResult, setTestResult] = useState<AiProbeResult | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setDraft(aiSettings ?? DEFAULT_AI_SETTINGS)
      setProbeResult(null)
      setTestResult(null)
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [aiSettings, open])

  const handleProbeOllama = useCallback(async () => {
    setProbing(true)
    setTestResult(null)
    try {
      const result = await window.litheDesk.probeOllama(draft.ollamaBaseUrl)
      setProbeResult(result)
      setModels(result.models)
      if (result.reachable && result.models.length > 0 && !draft.model.trim()) {
        const first = result.models[0]
        if (first) {
          setDraft((prev) => ({ ...prev, model: first.id }))
        }
      }
    } catch (err) {
      setProbeResult({
        reachable: false,
        baseUrl: draft.ollamaBaseUrl,
        models: [],
        latencyMs: 0,
        error: err instanceof Error ? err.message : '检测失败'
      })
    } finally {
      setProbing(false)
    }
  }, [draft.model, draft.ollamaBaseUrl])

  const handleListOpenAiModels = useCallback(async () => {
    setProbing(true)
    setTestResult(null)
    try {
      const result = await window.litheDesk.listAiModels(draft)
      setProbeResult(result)
      setModels(result.models)
    } catch (err) {
      setProbeResult({
        reachable: false,
        baseUrl: draft.openaiBaseUrl,
        models: [],
        latencyMs: 0,
        error: err instanceof Error ? err.message : '拉取模型列表失败'
      })
    } finally {
      setProbing(false)
    }
  }, [draft])

  const handleTest = useCallback(async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await window.litheDesk.testAiConnection(draft)
      setTestResult(result)
    } catch (err) {
      setTestResult({
        reachable: false,
        baseUrl: draft.provider === 'ollama' ? draft.ollamaBaseUrl : draft.openaiBaseUrl,
        models: [],
        latencyMs: 0,
        error: err instanceof Error ? err.message : '连接测试失败'
      })
    } finally {
      setTesting(false)
    }
  }, [draft])

  const handleSave = useCallback(async () => {
    setSaving(true)
    try {
      await onSave(draft)
      onClose()
    } finally {
      setSaving(false)
    }
  }, [draft, onClose, onSave])

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) {
      onClose()
    }
  }

  const setProvider = (provider: AiProviderMode) => {
    setDraft((prev) => ({ ...prev, provider }))
    setProbeResult(null)
    setTestResult(null)
  }

  const showOfflinePublicWarning =
    draft.provider === 'openai-compatible' &&
    offlineLock &&
    draft.openaiBaseUrl.trim().length > 0 &&
    !isLoopbackUrl(draft.openaiBaseUrl)

  const clampedTemperature = Math.min(1, Math.max(0, draft.temperature))
  const writingStyle = describeWritingStyle(clampedTemperature)

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={handleBackdropClick}
      aria-label="AI 模型设置"
    >
      <div className="settings-dialog-inner">
        <header className="settings-dialog-header">
          <h2 className="settings-dialog-title">AI 模型设置</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭设置"
            title="关闭 (Esc)"
          >
            <X size={16} />
          </button>
        </header>

        <div className="settings-dialog-body">
          <div className="settings-segmented" role="tablist" aria-label="模型提供商">
            <button
              type="button"
              role="tab"
              aria-selected={draft.provider === 'ollama'}
              className={`settings-seg-btn ${draft.provider === 'ollama' ? 'settings-seg-btn--active' : ''}`}
              onClick={() => setProvider('ollama')}
            >
              本机 Ollama
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={draft.provider === 'openai-compatible'}
              className={`settings-seg-btn ${draft.provider === 'openai-compatible' ? 'settings-seg-btn--active' : ''}`}
              onClick={() => setProvider('openai-compatible')}
            >
              OpenAI 兼容端点
            </button>
          </div>

          {draft.provider === 'ollama' ? (
            <div className="settings-section">
              <label className="settings-field">
                <span className="settings-label">Ollama Base URL</span>
                <div className="settings-row">
                  <input
                    type="text"
                    className="settings-input"
                    value={draft.ollamaBaseUrl}
                    onChange={(e) => setDraft((prev) => ({ ...prev, ollamaBaseUrl: e.target.value }))}
                    placeholder="http://127.0.0.1:11434"
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleProbeOllama()}
                    disabled={probing}
                  >
                    <RefreshCw size={13} />
                    <span>{probing ? '检测中…' : '重新检测'}</span>
                  </button>
                </div>
              </label>

              <label className="settings-field">
                <span className="settings-label">模型名称</span>
                <input
                  type="text"
                  className="settings-input"
                  value={draft.model}
                  onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                  placeholder="qwen2.5:7b"
                />
              </label>

              {models.length > 0 && (
                <div className="settings-model-list">
                  <span className="settings-label">已安装模型</span>
                  <div className="settings-model-chips">
                    {models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`ai-chat-chip ${draft.model === m.id ? 'ai-chat-chip--active' : ''}`}
                        onClick={() => setDraft((prev) => ({ ...prev, model: m.id }))}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {probeResult && !probeResult.reachable && (
                <div className="settings-guide">
                  <div className="settings-guide-title">未检测到本机 Ollama，请按三步完成装机：</div>
                  <ol className="settings-guide-steps">
                    <li>下载并安装 Ollama（保持默认本地端口 11434）</li>
                    <li>
                      在终端执行：<code>ollama run qwen2.5:7b</code>
                    </li>
                    <li>启动后点击上方「重新检测」即可自动加载已装模型</li>
                  </ol>
                </div>
              )}
            </div>
          ) : (
            <div className="settings-section">
              <label className="settings-field">
                <span className="settings-label">Base URL</span>
                <input
                  type="text"
                  className="settings-input"
                  value={draft.openaiBaseUrl}
                  onChange={(e) => setDraft((prev) => ({ ...prev, openaiBaseUrl: e.target.value }))}
                  placeholder="https://api.openai.com/v1"
                />
              </label>

              {showOfflinePublicWarning && (
                <div className="settings-notice">
                  当前「纯离线安全锁」已开启，公网端点请求将被主进程拦截；如需调用公网 API，请先在标题栏解锁。
                </div>
              )}

              <label className="settings-field">
                <span className="settings-label">模型名称</span>
                <div className="settings-row">
                  <input
                    type="text"
                    className="settings-input"
                    value={draft.model}
                    onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder="gpt-4o-mini"
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleListOpenAiModels()}
                    disabled={probing}
                  >
                    <RefreshCw size={13} />
                    <span>{probing ? '拉取中…' : '拉取模型列表'}</span>
                  </button>
                </div>
              </label>

              {models.length > 0 && (
                <div className="settings-model-chips">
                  {models.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`ai-chat-chip ${draft.model === m.id ? 'ai-chat-chip--active' : ''}`}
                      onClick={() => setDraft((prev) => ({ ...prev, model: m.id }))}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              )}

              <label className="settings-field">
                <span className="settings-label">API Key（可选，本机端点可留空）</span>
                <div className="settings-row">
                  <input
                    type={showKey ? 'text' : 'password'}
                    className="settings-input"
                    value={draft.apiKey}
                    onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder="sk-..."
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
            </div>
          )}

          <div className="settings-style-card">
            <div className="settings-style-header">
              <div className="settings-style-title-group">
                <span className="settings-label">表达风格</span>
                <span className="settings-style-value">{clampedTemperature.toFixed(2)}</span>
              </div>
              <span className="settings-style-badge">{writingStyle.label}</span>
            </div>
            <input
              type="range"
              className="settings-style-slider"
              min={0}
              max={1}
              step={0.05}
              value={clampedTemperature}
              aria-label="表达风格"
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, temperature: Number(e.target.value) }))
              }
            />
            <div className="settings-style-ticks" aria-hidden="true">
              <span>严谨</span>
              <span>均衡</span>
              <span>创意</span>
            </div>
            <p className="settings-style-detail">{writingStyle.detail}</p>
          </div>

          {onCheckUpdates && (
            <div className="settings-update-card">
              <div className="settings-style-header">
                <span className="settings-label">软件更新</span>
                {appVersion && (
                  <span className="settings-style-value">当前版本 v{appVersion}</span>
                )}
              </div>
              <div className="settings-update-row">
                <label className="ai-chat-toggle">
                  <input
                    type="checkbox"
                    checked={updateSettings?.autoCheckOnStartup ?? true}
                    onChange={(e) => onToggleAutoCheckUpdates?.(e.target.checked)}
                  />
                  <span>解锁联网后，启动时自动检查新版本</span>
                </label>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onCheckUpdates}
                >
                  立即检查更新
                </button>
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`settings-test-result ${testResult.reachable ? 'settings-test-result--ok' : 'settings-test-result--err'}`}
            >
              {testResult.reachable
                ? `连接成功（${testResult.latencyMs} ms）`
                : `连接失败：${testResult.error || '请检查地址、模型名或离线锁设置'}`}
            </div>
          )}
        </div>

        <footer className="settings-dialog-footer">
          <div className="settings-dialog-footer-left">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void handleTest()}
              disabled={testing}
            >
              {testing ? '测试中…' : '测试连接'}
            </button>
            {onOpenOnboarding && (
              <button
                type="button"
                className="settings-link-btn"
                onClick={onOpenOnboarding}
              >
                查看新手引导
              </button>
            )}
          </div>
          <div className="settings-dialog-footer-right">
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? '保存中…' : '保存配置'}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
