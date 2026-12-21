import type {
  AppSettings,
  DraftRecord,
  OfflineGuardStats,
  ReferenceDocSummary,
  StartupMetrics
} from '@shared/ipc'

export interface AppBootstrapData {
  settings: AppSettings
  offlineStats: OfflineGuardStats
  metrics: StartupMetrics
  references: ReferenceDocSummary[]
  untitledDraft: DraftRecord | null
  appVersion: string
}

export async function loadAppBootstrap(): Promise<AppBootstrapData> {
  const [settings, offlineStats, metrics, references, untitledDraft, appVersion] =
    await Promise.all([
      window.litheDesk.getSettings(),
      window.litheDesk.getOfflineStats(),
      window.litheDesk.getMetrics(),
      window.litheDesk.listReferences(),
      window.litheDesk.loadDraft('__untitled__').catch(() => null),
      window.litheDesk.getAppVersion().catch(() => '')
    ])

  return {
    settings,
    offlineStats,
    metrics,
    references,
    untitledDraft,
    appVersion
  }
}
