import { useEffect, useId, useRef, useState } from 'react'
import { Check, Copy, Download, ExternalLink, FolderOpen, RefreshCw, X } from 'lucide-react'
import type {
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadProgressEvent
} from '@shared/ipc'
import {
  formatBytes,
  formatPackageKindLabel
} from '@shared/update-policy'

interface UpdateModalProps {
  open: boolean
  checking: boolean
  installing: boolean
  installError: string | null
  result: UpdateCheckResult | null
  downloadProgress: UpdateDownloadProgressEvent | null
  onClose: () => void
  onRetryCheck: () => void
  onStartDownload: (asset: UpdateAssetInfo) => void
  onCancelDownload: () => void
  onOpenReleasePage: (url?: string) => void
  onRevealDownloaded: () => void
  onLaunchInstaller: () => void
  onIgnoreVersion: (version: string) => void
}

export function UpdateModal({
  open,
  checking,
  installing,
  installError,
  result,
  downloadProgress,
  onClose,
  onRetryCheck,
  onStartDownload,
  onCancelDownload,
  onOpenReleasePage,
  onRevealDownloaded,
  onLaunchInstaller,
  onIgnoreVersion
}: UpdateModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [copiedCmd, setCopiedCmd] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setCopiedCmd(false)
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd)
      setCopiedCmd(true)
      window.setTimeout(() => setCopiedCmd(false), 1800)
    } catch {
      // Fallback: user can still manually select the monospace command text
    }
  }

  const asset = result?.recommendedAsset ?? null
  const dlState = downloadProgress?.state ?? null
  const isDownloading = dlState === 'downloading'
  const isCompleted = dlState === 'completed'
  const canAutoInstall = Boolean(downloadProgress?.canAutoInstall)
  const targetInstallPath = downloadProgress?.targetInstallPath ?? null
  const isBusy = isDownloading || installing
  const totalBytes = downloadProgress?.totalBytes || asset?.sizeBytes || 0
  const downloadedBytes = downloadProgress?.downloadedBytes ?? 0
  const progressPercent =
    totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0

  return (
    <dialog
      ref={dialogRef}
      className="lithe-dialog lithe-dialog--wide"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!isBusy) {
          onClose()
        }
      }}
    >
      <div className="lithe-dialog-body">
        <div className="update-header">
          <h1 id={titleId} className="lithe-dialog-title">
            {checking
              ? '正在检查更新'
              : result?.status === 'update-available'
                ? `发现新版本 v${result.latestVersion}`
                : result?.status === 'up-to-date'
                  ? '已是最新版本'
                  : '检查更新'}
          </h1>
          <button
            type="button"
            className="icon-btn"
            aria-label="关闭"
            onClick={onClose}
            disabled={isBusy}
          >
            <X size={15} />
          </button>
        </div>

        {checking && (
          <div className="update-state-box">
            <RefreshCw size={16} className="update-spin" />
            <span>正在检查 GitHub Releases 最新版本…</span>
          </div>
        )}

        {!checking && result?.status === 'update-available' && (
          <>
            <div className="update-version-row">
              <span className="status-pill status-pill--saved">新版本 v{result.latestVersion}</span>
              <span className="update-current-ver">当前 v{result.currentVersion}</span>
              {result.publishedAt && (
                <span className="update-current-ver">
                  发布于 {result.publishedAt.slice(0, 10)}
                </span>
              )}
            </div>

            {result.usedOfflineBypass && (
              <div className="update-note">
                本次为手动发起的更新检查，纯离线安全锁仍保持开启。
              </div>
            )}

            <div className="update-notes-box">
              {result.releaseNotes?.trim() || '本次发布包含体验优化与问题修复。'}
            </div>

            {asset && (
              <div className="update-asset-card">
                <div className="update-asset-meta">
                  <span className="update-asset-kind">
                    {formatPackageKindLabel(asset.kind)}
                  </span>
                  <span className="update-asset-size">{formatBytes(asset.sizeBytes)}</span>
                </div>
                <div className="update-asset-name" title={asset.name}>
                  {asset.name}
                </div>
              </div>
            )}

            {isDownloading && (
              <div className="update-progress-wrap">
                <div className="update-progress-track">
                  <div
                    className="update-progress-fill"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="update-progress-caption">
                  <span>
                    正在下载：{formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}
                  </span>
                  <span>{progressPercent}%</span>
                </div>
              </div>
            )}

            {isCompleted && downloadProgress && (
              <div className="update-complete-box">
                <div className="update-complete-title">
                  安装包已下载至：{downloadProgress.savedPath}
                </div>
                {canAutoInstall ? (
                  <p className="update-complete-hint">
                    {downloadProgress.packageKind === 'win-nsis'
                      ? targetInstallPath
                        ? `将自动覆盖当前安装目录（${targetInstallPath}）并在完成后重启 LitheDesk，保留所有文档和设置。`
                        : '将自动覆盖现有版本并在完成后重启 LitheDesk，保留所有文档和设置。'
                      : downloadProgress.packageKind === 'linux-appimage' && targetInstallPath
                        ? `将自动替换当前程序文件（${targetInstallPath}）并立即重启 LitheDesk，保留所有文档和设置。`
                        : '点击「立即覆盖更新并重启」后将弹出系统管理员密码框，授权后自动覆盖升级并重启 LitheDesk，保留所有文档和设置。'}
                  </p>
                ) : (
                  <p className="update-complete-hint">
                    当前运行方式不支持自动替换，请打开下载目录手动运行新版安装包。
                  </p>
                )}

                {installError && (
                  <div className="update-error-box">{installError}</div>
                )}

                {downloadProgress.installCommand && (
                  <details
                    className="update-manual-fallback"
                    open={Boolean(installError) || !canAutoInstall}
                  >
                    <summary className="update-manual-summary">
                      手动终端命令（备用）
                    </summary>
                    <div className="update-manual-body">
                      <code className="update-cmd-box">{downloadProgress.installCommand}</code>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void handleCopyCommand(downloadProgress.installCommand!)}
                      >
                        {copiedCmd ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedCmd ? '已复制命令' : '复制升级命令'}</span>
                      </button>
                    </div>
                  </details>
                )}
              </div>
            )}

            {(dlState === 'error' || dlState === 'canceled') && (
              <div className="update-error-box">
                {dlState === 'canceled'
                  ? '已取消下载。'
                  : `下载失败：${downloadProgress?.error || '请重试或打开浏览器下载。'}`}
              </div>
            )}

            <div className="update-footer">
              <div className="update-footer-left">
                {!isDownloading && !isCompleted && result.latestVersion && (
                  <button
                    type="button"
                    className="settings-link-btn"
                    onClick={() => onIgnoreVersion(result.latestVersion!)}
                  >
                    忽略此版本
                  </button>
                )}
                {!isBusy && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onOpenReleasePage(result.releaseUrl)}
                  >
                    <ExternalLink size={13} />
                    <span>浏览器打开下载页</span>
                  </button>
                )}
              </div>

              <div className="update-footer-right">
                {isDownloading ? (
                  <button type="button" className="btn-secondary" onClick={onCancelDownload}>
                    取消下载
                  </button>
                ) : isCompleted && downloadProgress ? (
                  <>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={installing}
                      onClick={onRevealDownloaded}
                    >
                      <FolderOpen size={13} />
                      <span>打开下载目录</span>
                    </button>
                    {canAutoInstall && (
                      <button
                        type="button"
                        className="btn-primary"
                        autoFocus
                        disabled={installing}
                        onClick={onLaunchInstaller}
                      >
                        {installing ? (
                          <RefreshCw size={13} className="update-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        <span>
                          {installing ? '正在覆盖安装…' : '立即覆盖更新并重启'}
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="btn-secondary" onClick={onClose}>
                      稍后提醒
                    </button>
                    {asset && (
                      <button
                        type="button"
                        className="btn-primary"
                        autoFocus
                        onClick={() => onStartDownload(asset)}
                      >
                        <Download size={13} />
                        <span>
                          {dlState === 'error' || dlState === 'canceled'
                            ? '重试下载'
                            : '下载新版安装包'}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {!checking && result?.status === 'up-to-date' && (
          <>
            <p className="lithe-dialog-desc">
              当前已是最新版本（v{result.currentVersion}），无需更新。
            </p>
            <div className="lithe-dialog-actions">
              <button type="button" className="btn-primary" autoFocus onClick={onClose}>
                知道了
              </button>
            </div>
          </>
        )}

        {!checking && result?.status === 'error' && (
          <>
            <div className="update-error-box">{result.error || '检查更新失败，请稍后重试。'}</div>
            <div className="lithe-dialog-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onOpenReleasePage(result.releaseUrl)}
              >
                <ExternalLink size={13} />
                <span>浏览器打开发布页</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onRetryCheck}>
                重试
              </button>
              <button type="button" className="btn-primary" autoFocus onClick={onClose}>
                关闭
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
