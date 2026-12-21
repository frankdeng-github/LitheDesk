import { useCallback, useEffect, useState } from 'react'
import type { AiModelContextInfo, AiSettings } from '@shared/ipc'

export interface UseAiFeatureOptions {
  onRefreshOfflineStats: () => Promise<void> | void
  onError: (message: string) => void
}

export function useAiFeature({ onRefreshOfflineStats, onError }: UseAiFeatureOptions) {
  const [aiSettings, setAiSettings] = useState<AiSettings | null>(null)
  const [modelContextInfo, setModelContextInfo] = useState<AiModelContextInfo | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)

  const hydrateFromBootstrap = useCallback(
    (settings: { ai: AiSettings; onboardingCompleted?: boolean }) => {
      setAiSettings(settings.ai)
      if (settings.onboardingCompleted === false) {
        setOnboardingOpen(true)
      }
    },
    []
  )

  useEffect(() => {
    if (!aiSettings) {
      setModelContextInfo(null)
      return
    }
    let active = true
    void window.litheDesk
      .inspectAiModelContext(aiSettings)
      .then((info) => {
        if (active) setModelContextInfo(info)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    aiSettings?.provider,
    aiSettings?.model,
    aiSettings?.ollamaBaseUrl,
    aiSettings?.openaiBaseUrl,
    aiSettings?.contextWindowTokens
  ])

  const handleQuickChangeContextWindow = useCallback(
    (nextTokens: number | null) => {
      if (!aiSettings) return
      const nextAi: AiSettings = {
        ...aiSettings,
        contextWindowTokens: nextTokens,
        ...(nextTokens !== null ? { maxDocumentContextChars: Math.floor(nextTokens / 0.65) } : {})
      }
      setAiSettings(nextAi)
      void window.litheDesk
        .updateSettings({ ai: nextAi })
        .then((updated) => {
          setAiSettings(updated.ai)
        })
        .catch((err) => {
          onError(err instanceof Error ? err.message : '保存上下文上限失败。')
        })
    },
    [aiSettings, onError]
  )

  const handleSaveAiSettings = useCallback(
    async (next: AiSettings) => {
      try {
        const updated = await window.litheDesk.updateSettings({ ai: next })
        setAiSettings(updated.ai)
        await onRefreshOfflineStats()
      } catch (err) {
        onError(err instanceof Error ? err.message : '保存 AI 模型设置失败。')
      }
    },
    [onError, onRefreshOfflineStats]
  )

  const handleCompleteOnboarding = useCallback(
    async (selectedOllamaModel?: string) => {
      try {
        const patch: { onboardingCompleted: boolean; ai?: AiSettings } = {
          onboardingCompleted: true
        }
        if (selectedOllamaModel && aiSettings) {
          patch.ai = {
            ...aiSettings,
            provider: 'ollama',
            model: selectedOllamaModel
          }
        }
        const updated = await window.litheDesk.updateSettings(patch)
        setAiSettings(updated.ai)
        setOnboardingOpen(false)
      } catch (err) {
        onError(err instanceof Error ? err.message : '保存新手引导状态失败。')
      }
    },
    [aiSettings, onError]
  )

  const handleDismissOnboarding = useCallback(() => {
    setOnboardingOpen(false)
    void window.litheDesk.updateSettings({ onboardingCompleted: true }).catch(() => {})
  }, [])

  const handleOpenAiSettingsFromOnboarding = useCallback(() => {
    void handleCompleteOnboarding(undefined).then(() => {
      setSettingsOpen(true)
    })
  }, [handleCompleteOnboarding])

  return {
    aiSettings,
    modelContextInfo,
    settingsOpen,
    setSettingsOpen,
    onboardingOpen,
    setOnboardingOpen,
    hydrateFromBootstrap,
    handleQuickChangeContextWindow,
    handleSaveAiSettings,
    handleCompleteOnboarding,
    handleDismissOnboarding,
    handleOpenAiSettingsFromOnboarding
  }
}
