import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { Check, FileText, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react'
import type { AiModelInfo, AiProbeResult, AiSettings } from '@shared/ipc'

interface OnboardingModalProps {
  open: boolean
  aiSettings: AiSettings | null
  onClose: () => void
  onComplete: (selectedOllamaModel?: string) => Promise<void>
  onOpenAiSettings: () => void
}

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'

type Step = 1 | 2 | 3

export function OnboardingModal({
  open,
  aiSettings,
  onClose,
  onComplete,
  onOpenAiSettings
}: OnboardingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<Step>(1)
  const [probing, setProbing] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [models, setModels] = useState<AiModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [probeResult, setProbeResult] = useState<AiProbeResult | null>(null)

  const ollamaBaseUrl = aiSettings?.ollamaBaseUrl || DEFAULT_OLLAMA_URL

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setStep(1)
      setProbeResult(null)
      setModels([])
      setSelectedModel(aiSettings?.provider === 'ollama' ? aiSettings.model : '')
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [aiSettings?.model, aiSettings?.provider, open])

  const handleProbeOllama = useCallback(async () => {
    setProbing(true)
    try {
      const result = await window.litheDesk.probeOllama(ollamaBaseUrl)
      setProbeResult(result)
      setModels(result.models)
      if (result.reachable && result.models.length > 0) {
        setSelectedModel((prev) => prev || result.models[0]?.id || '')
      }
    } catch (err) {
      setProbeResult({
        reachable: false,
        baseUrl: ollamaBaseUrl,
        models: [],
        latencyMs: 0,
        error: err instanceof Error ? err.message : '检测失败'
      })
    } finally {
      setProbing(false)
    }
  }, [ollamaBaseUrl])

  const handleFinish = useCallback(
    async (modelOverride?: string) => {
      setFinishing(true)
      try {
        await onComplete(modelOverride)
      } finally {
        setFinishing(false)
      }
    },
    [onComplete]
  )

  const handleSkipPureWriting = useCallback(async () => {
    setFinishing(true)
    try {
      await onComplete(undefined)
    } finally {
      setFinishing(false)
    }
  }, [onComplete])

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialogRef.current) {
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog onboarding-dialog"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={handleBackdropClick}
      aria-label="欢迎使用 LitheDesk"
    >
      <div className="settings-dialog-inner">
        <header className="settings-dialog-header">
          <div className="onboarding-header-left">
            <h2 className="settings-dialog-title">欢迎使用 LitheDesk</h2>
            <span className="onboarding-step-indicator">第 {step} / 3 步</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭引导"
            title="关闭 (Esc)"
          >
            <X size={16} />
          </button>
        </header>

        <div className="onboarding-progress" aria-hidden="true">
          <span className={`onboarding-dot ${step >= 1 ? 'onboarding-dot--active' : ''}`} />
          <span className={`onboarding-dot ${step >= 2 ? 'onboarding-dot--active' : ''}`} />
          <span className={`onboarding-dot ${step >= 3 ? 'onboarding-dot--active' : ''}`} />
        </div>

        <div className="settings-dialog-body onboarding-body">
          {step === 1 && (
            <div className="onboarding-step">
              <p className="onboarding-lead">
                轻墨书案，专为纯本地中文写作设计。所有内容与设置默认只留在你的设备里。
              </p>
              <ul className="onboarding-list">
                <li className="onboarding-list-item">
                  <ShieldCheck size={16} className="onboarding-list-icon" aria-hidden="true" />
                  <div>
                    <div className="onboarding-list-title">零账号 · 零遥测</div>
                    <div className="onboarding-list-desc">
                      无需注册登录，不收集任何使用统计、埋点或文档元数据。
                    </div>
                  </div>
                </li>
                <li className="onboarding-list-item">
                  <Lock size={16} className="onboarding-list-icon" aria-hidden="true" />
                  <div>
                    <div className="onboarding-list-title">默认纯离线安全锁</div>
                    <div className="onboarding-list-desc">
                      主进程默认拦截一切非本机外发请求，仅在你主动解锁后才允许连接公网端点。
                    </div>
                  </div>
                </li>
                <li className="onboarding-list-item">
                  <FileText size={16} className="onboarding-list-icon" aria-hidden="true" />
                  <div>
                    <div className="onboarding-list-title">纯净 .md 落盘</div>
                    <div className="onboarding-list-desc">
                      直接读写本地 Markdown 文件，无私有数据库、无多余 frontmatter 杂质。
                    </div>
                  </div>
                </li>
              </ul>
            </div>
          )}

          {step === 2 && (
            <div className="onboarding-step">
              <p className="onboarding-lead">
                你可以立刻接通本机 Ollama 使用离线 AI 润色与问答，也可以跳过直接纯写作。
              </p>

              <div className="onboarding-probe-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleProbeOllama()}
                  disabled={probing}
                >
                  <RefreshCw size={13} />
                  <span>{probing ? '检测中…' : '检测本机 Ollama'}</span>
                </button>
                <span className="onboarding-probe-url">{ollamaBaseUrl}</span>
              </div>

              {probeResult?.reachable && (
                <div className="settings-test-result settings-test-result--ok">
                  已连接本机 Ollama（{probeResult.latencyMs} ms），检测到 {models.length} 个模型
                </div>
              )}

              {models.length > 0 && (
                <div className="settings-model-list">
                  <span className="settings-label">点击一键选中已装模型</span>
                  <div className="settings-model-chips">
                    {models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`ai-chat-chip ${selectedModel === m.id ? 'ai-chat-chip--active' : ''}`}
                        onClick={() => setSelectedModel(m.id)}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {probeResult && !probeResult.reachable && (
                <div className="settings-guide">
                  <div className="settings-guide-title">
                    未检测到本机 Ollama，可按三步完成装机：
                  </div>
                  <ol className="settings-guide-steps">
                    <li>下载并安装 Ollama（保持默认本地端口 11434）</li>
                    <li>
                      在终端执行：<code>ollama run qwen2.5:7b</code>
                    </li>
                    <li>启动后点击上方「检测本机 Ollama」重新检测</li>
                  </ol>
                </div>
              )}

              <div className="onboarding-shortcuts">
                <button
                  type="button"
                  className="settings-link-btn"
                  onClick={onOpenAiSettings}
                >
                  改用 OpenAI 兼容端点
                </button>
                <button
                  type="button"
                  className="settings-link-btn"
                  onClick={() => void handleSkipPureWriting()}
                  disabled={finishing}
                >
                  暂时跳过，先纯写作
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="onboarding-step">
              <div className="onboarding-done-badge">
                <Check size={18} aria-hidden="true" />
              </div>
              <div className="onboarding-done-title">已准备就绪，可以开始写作</div>
              <p className="onboarding-lead">
                {selectedModel
                  ? `已选定本机模型「${selectedModel}」，写作时可在右侧 AI 面板或划词菜单中直接调用。`
                  : '当前为纯离线写作模式，之后随时可在右上角「AI 模型设置」中重新接通模型或查看本引导。'}
              </p>
            </div>
          )}
        </div>

        <footer className="settings-dialog-footer">
          <div>
            {step > 1 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                disabled={finishing}
              >
                上一步
              </button>
            )}
          </div>
          <div className="settings-dialog-footer-right">
            {step === 1 && (
              <button type="button" className="btn-primary" onClick={() => setStep(2)}>
                下一步
              </button>
            )}
            {step === 2 && (
              <button type="button" className="btn-primary" onClick={() => setStep(3)}>
                下一步
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleFinish(selectedModel || undefined)}
                disabled={finishing}
              >
                {finishing ? '保存中…' : '开始写作'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  )
}
