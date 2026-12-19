import { useEffect, useId, useRef } from 'react'

interface NewDocumentGuardModalProps {
  open: boolean
  fileName: string
  onSaveAndCreate: () => void
  onDiscardAndCreate: () => void
  onCancel: () => void
}

export function NewDocumentGuardModal({
  open,
  fileName,
  onSaveAndCreate,
  onDiscardAndCreate,
  onCancel
}: NewDocumentGuardModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="lithe-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <div className="lithe-dialog-body">
        <h1 id={titleId} className="lithe-dialog-title">
          新建前如何处理当前草稿？
        </h1>
        <p className="lithe-dialog-desc">
          当前「{fileName}」尚未保存为正式 .md 文件。你可以先保存到本地文件夹，避免内容丢失。
        </p>
        <div className="lithe-dialog-actions">
          <button
            type="button"
            className="btn-primary"
            autoFocus
            onClick={onSaveAndCreate}
          >
            保存并新建
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={onDiscardAndCreate}
          >
            不保存，直接新建
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={onCancel}
          >
            取消
          </button>
        </div>
      </div>
    </dialog>
  )
}
