import type { InfoNotice } from './useNotifications'

interface AppBannersProps {
  errorMessage: string | null
  infoNotice: InfoNotice | null
  onCloseError: () => void
  onCloseInfo: () => void
}

export function AppBanners({
  errorMessage,
  infoNotice,
  onCloseError,
  onCloseInfo
}: AppBannersProps) {
  return (
    <>
      {errorMessage && (
        <div className="error-banner" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="error-banner-close"
            onClick={onCloseError}
          >
            关闭
          </button>
        </div>
      )}

      {infoNotice && (
        <div className="info-banner" role="status" aria-live="polite">
          <span>{infoNotice.message}</span>
          <div className="info-banner-actions">
            {infoNotice.actionLabel && infoNotice.onAction && (
              <button
                type="button"
                className="info-banner-action"
                onClick={() => {
                  const action = infoNotice.onAction
                  onCloseInfo()
                  action?.()
                }}
              >
                {infoNotice.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="info-banner-close"
              onClick={onCloseInfo}
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </>
  )
}
