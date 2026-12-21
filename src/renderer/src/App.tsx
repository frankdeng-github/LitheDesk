import { useEffect, useMemo, useRef } from 'react'
import { countChineseDocumentStats } from '@shared/word-count'
import { AiChatPane } from './features/ai/AiChatPane'
import { AiSettingsModal } from './features/ai/AiSettingsModal'
import { OnboardingModal } from './features/ai/OnboardingModal'
import { SelectionAiPopover } from './features/ai/SelectionAiPopover'
import { useAiFeature } from './features/ai/useAiFeature'
import { DocxPreviewBanner } from './features/document/DocxPreviewBanner'
import { NewDocumentGuardModal } from './features/document/NewDocumentGuardModal'
import { useDocumentSession } from './features/document/useDocumentSession'
import { EditorCanvas } from './features/editor/EditorCanvas'
import { RightOutlinePane } from './features/editor/RightOutlinePane'
import { Toolbar } from './features/editor/Toolbar'
import { useEditorAppearance } from './features/editor/useEditorAppearance'
import { useTheme } from './features/editor/useTheme'
import { ExportModal } from './features/export/ExportModal'
import { useExportFeature } from './features/export/useExportFeature'
import { ReferencePanel } from './features/references/ReferencePanel'
import { useReferences } from './features/references/useReferences'
import { AppBanners } from './features/shell/AppBanners'
import { loadAppBootstrap } from './features/shell/bootstrap'
import { StatusBar } from './features/shell/StatusBar'
import { TitleBar } from './features/shell/TitleBar'
import { useAppCommands } from './features/shell/useAppCommands'
import { useAppShell } from './features/shell/useAppShell'
import { useNotifications } from './features/shell/useNotifications'
import { UpdateModal } from './features/update/UpdateModal'
import { useAppUpdate } from './features/update/useAppUpdate'
import { Sidebar } from './features/workspace/Sidebar'
import { useWorkspace } from './features/workspace/useWorkspace'

export function App() {
  const { errorMessage, infoNotice, reportError, clearError, showInfo, clearInfo } =
    useNotifications()
  const shell = useAppShell({ onError: reportError })
  const { resolvedTheme, setThemeLocal, toggleTheme } = useTheme('system')
  const appearance = useEditorAppearance({ onError: reportError, onInfo: showInfo })
  const workspace = useWorkspace({ activeDocumentPath: null, onError: reportError })
  const refs = useReferences({ onError: reportError })
  const ai = useAiFeature({
    onRefreshOfflineStats: shell.refreshOfflineStats,
    onError: reportError
  })
  const exportFeature = useExportFeature()

  const doc = useDocumentSession({
    editor: appearance.editor,
    workspacePath: workspace.workspacePath,
    onRecentFileUsed: workspace.recordRecentFileLocal,
    onRecentFileRenamed: workspace.replaceRecentFileLocal,
    onRefreshWorkspaceTree: workspace.refreshTree,
    onError: reportError,
    onClearError: clearError,
    onInfo: showInfo,
    onClearInfo: clearInfo
  })

  const update = useAppUpdate({
    flushPendingSave: doc.flushPendingSave,
    onError: reportError,
    onInfo: (message) => showInfo({ message })
  })

  const bootstrappedRef = useRef(false)
  useEffect(() => {
    if (bootstrappedRef.current) return
    bootstrappedRef.current = true
    let active = true
    void loadAppBootstrap()
      .then((data) => {
        if (!active) return
        setThemeLocal(data.settings.theme)
        appearance.hydrateFromBootstrap(data.settings, () => active)
        shell.hydrateFromBootstrap(data)
        ai.hydrateFromBootstrap(data.settings)
        exportFeature.hydrateFromBootstrap(data.settings.export)
        refs.hydrateFromBootstrap(data.references)
        workspace.hydrateFromBootstrap(data.settings, () => active)
        update.hydrateFromBootstrap({
          appVersion: data.appVersion,
          offlineLock: data.settings.offlineLock,
          update: data.settings.update ?? null
        })
        doc.restoreUntitledDraft(data.untitledDraft)
      })
      .catch(() => {
        // Initial load may fail in degraded environments
      })
    return () => {
      active = false
    }
  }, [])

  useAppCommands({
    onNewDocument: () => doc.handleCreateDocument(),
    onOpenFile: () => doc.handleOpenFile(),
    onOpenFolder: () => workspace.openFolder(),
    onSave: () => doc.saveNow(),
    onSaveAs: () => { void doc.handleSaveAs(doc.content) },
    onToggleSidebar: () => shell.setSidebarOpen((v) => !v),
    onToggleOutline: () => shell.setOutlineOpen((v) => !v),
    onZoomIn: appearance.zoomIn,
    onZoomOut: appearance.zoomOut,
    onZoomReset: appearance.zoomReset,
    onOpenExport: exportFeature.openExport,
    onOpenSettings: () => ai.setSettingsOpen(true),
    onCheckUpdates: () => update.handleManualCheckUpdates()
  })

  const stats = useMemo(() => countChineseDocumentStats(doc.content), [doc.content])

  return (
    <div className="app-shell">
      <TitleBar
        fileName={doc.fileName} documentPath={doc.documentPath} isDirty={doc.isDirty}
        saveStatus={doc.saveStatus} sidebarOpen={shell.sidebarOpen} outlineOpen={shell.outlineOpen}
        resolvedTheme={resolvedTheme} offlineLock={shell.offlineLock} offlineStats={shell.offlineStats}
        onToggleSidebar={() => shell.setSidebarOpen((v) => !v)}
        onToggleOutline={() => shell.setOutlineOpen((v) => !v)}
        onToggleTheme={toggleTheme} onToggleOfflineLock={() => void shell.toggleOfflineLock()}
        onOpenSettings={() => ai.setSettingsOpen(true)} onOpenExport={exportFeature.openExport}
        onSaveNow={() => void doc.saveNow()}
        onRenameDocument={(newName) => void doc.handleRenameDocument(newName)}
      />

      <AppBanners errorMessage={errorMessage} infoNotice={infoNotice} onCloseError={clearError} onCloseInfo={clearInfo} />

      <div className="workspace-body">
        {shell.sidebarOpen && (
          <Sidebar
            workspacePath={workspace.workspacePath} tree={workspace.tree} recentFiles={workspace.recentFiles}
            activePath={doc.documentPath} width={workspace.sidebarWidth} fileViewMode={workspace.fileViewMode}
            showEmptyFolders={workspace.showEmptyFolders} expandedFolders={workspace.expandedFolders}
            referencesCount={refs.references.length}
            referencesSlot={
              <ReferencePanel
                references={refs.references} busy={refs.referencesBusy} fullHeight
                onAddFiles={() => void refs.handleAddReferenceFiles()}
                onDropPaths={(paths) => void refs.handleDropReferencePaths(paths)}
                onToggle={(refId, enabled) => void refs.handleToggleReference(refId, enabled)}
                onRemove={(refId) => void refs.handleRemoveReference(refId)}
                onOpenReference={(path) => void doc.handleSelectFile(path)}
              />
            }
            onResizeWidth={workspace.setSidebarWidth} onCommitWidth={workspace.commitSidebarWidth}
            onChangeFileViewMode={workspace.changeFileViewMode}
            onToggleShowEmptyFolders={workspace.toggleShowEmptyFolders}
            onChangeExpandedFolders={workspace.changeExpandedFolders}
            onOpenFolder={() => void workspace.openFolder()}
            onOpenFile={() => void doc.handleOpenFile()}
            onCreateDocument={(targetDir) => void doc.handleCreateDocument(targetDir)}
            onSelectFile={(path) => void doc.handleSelectFile(path)}
            onAddFileToReferences={(path) => void refs.handleDropReferencePaths([path])}
          />
        )}

        <div className="center-column">
          <Toolbar
            editor={appearance.editor} fontFamily={appearance.fontFamily} localFonts={appearance.localFonts}
            onChangeFontFamily={appearance.changeFontFamily}
            onInsertImage={() => void doc.handleInsertImage()}
          />
          {doc.pendingDocxSource && (
            <DocxPreviewBanner
              pendingDocxSource={doc.pendingDocxSource}
              onOpenExisting={(path) => void doc.handleSelectFile(path)}
            />
          )}
          <EditorCanvas
            documentKey={doc.documentKey} documentPath={doc.documentPath} initialMarkdown={doc.initialMarkdown}
            overlaySlot={
              <SelectionAiPopover
                editor={appearance.editor} aiSettings={ai.aiSettings}
                onOpenSettings={() => ai.setSettingsOpen(true)} onError={reportError}
              />
            }
            onEditorReady={appearance.setEditor} onMarkdownChange={doc.handleMarkdownChange}
            onDropDocumentPath={(path) => void doc.handleSelectFile(path)}
            onWheelZoom={(dir) => (dir === 'in' ? appearance.zoomIn() : appearance.zoomOut())}
            onError={reportError}
          />
        </div>

        {shell.outlineOpen && (
          <RightOutlinePane
            editor={appearance.editor}
            chatSlot={
              <AiChatPane
                editor={appearance.editor} documentContent={doc.content} aiSettings={ai.aiSettings}
                modelContextInfo={ai.modelContextInfo} references={refs.references}
                onOpenSettings={() => ai.setSettingsOpen(true)}
                onQuickChangeContextWindow={ai.handleQuickChangeContextWindow}
                onError={reportError}
              />
            }
          />
        )}
      </div>

      <StatusBar
        stats={stats} documentPath={doc.documentPath}
        coldStartMs={shell.metrics?.coldStartMs ?? null}
        lastSaveMs={doc.lastSaveMs ?? shell.metrics?.lastAtomicSaveMs ?? null}
        zoom={appearance.editorZoom}
        onZoomIn={appearance.zoomIn} onZoomOut={appearance.zoomOut}
        onZoomChange={appearance.changeZoom} onZoomReset={appearance.zoomReset}
      />

      <AiSettingsModal
        open={ai.settingsOpen} aiSettings={ai.aiSettings} modelContextInfo={ai.modelContextInfo}
        offlineLock={shell.offlineLock} appVersion={update.appVersion} updateSettings={update.updateSettings}
        onToggleAutoCheckUpdates={update.handleToggleAutoCheckUpdates}
        onCheckUpdates={() => { ai.setSettingsOpen(false); void update.handleManualCheckUpdates() }}
        onClose={() => ai.setSettingsOpen(false)} onSave={ai.handleSaveAiSettings}
        onOpenOnboarding={() => { ai.setSettingsOpen(false); ai.setOnboardingOpen(true) }}
      />

      <OnboardingModal
        open={ai.onboardingOpen} aiSettings={ai.aiSettings} onClose={ai.handleDismissOnboarding}
        onComplete={ai.handleCompleteOnboarding} onOpenAiSettings={ai.handleOpenAiSettingsFromOnboarding}
      />

      <ExportModal
        open={exportFeature.exportOpen} documentContent={doc.content} documentPath={doc.documentPath}
        fileName={doc.fileName} exportSettings={exportFeature.exportSettings}
        onClose={exportFeature.closeExport} onError={reportError}
      />

      <NewDocumentGuardModal
        open={doc.newDocGuardOpen} fileName={doc.fileName}
        onSaveAndCreate={() => void doc.handleSaveAndCreateNew()}
        onDiscardAndCreate={() => void doc.handleDiscardAndCreateNew()}
        onCancel={() => doc.setNewDocGuardOpen(false)}
      />

      <UpdateModal
        open={update.updateModalOpen} checking={update.updateChecking} installing={update.updateInstalling}
        installError={update.updateInstallError} result={update.updateResult}
        downloadProgress={update.updateDownloadProgress}
        onClose={() => update.setUpdateModalOpen(false)}
        onRetryCheck={() => void update.handleManualCheckUpdates()}
        onStartDownload={update.handleStartUpdateDownload}
        onCancelDownload={() => void window.litheDesk.abortUpdateDownload()}
        onOpenReleasePage={(url) => void window.litheDesk.openUpdateReleasePage(url)}
        onRevealDownloaded={() => void window.litheDesk.revealDownloadedUpdate()}
        onLaunchInstaller={() => void update.handleInstallDownloadedUpdate()}
        onIgnoreVersion={update.handleIgnoreUpdateVersion}
      />
    </div>
  )
}
