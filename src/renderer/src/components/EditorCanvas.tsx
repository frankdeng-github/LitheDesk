import { useEffect, useRef } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import type { AiSettings } from '@shared/ipc'
import { createEditorExtensions } from '../editor/extensions'
import {
  parseMarkdownToJson,
  serializeJsonToMarkdown,
  toDisplayImageUrl
} from '../editor/markdown-codec'
import { SelectionAiPopover } from './SelectionAiPopover'

interface EditorCanvasProps {
  documentKey: string
  documentPath: string | null
  initialMarkdown: string
  aiSettings: AiSettings | null
  onOpenSettings: () => void
  onEditorReady: (editor: Editor) => void
  onMarkdownChange: (markdown: string) => void
  onError: (message: string) => void
}

function getDirName(filePath: string | null): string | null {
  if (!filePath) return null
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return idx >= 0 ? filePath.slice(0, idx) : null
}

export function EditorCanvas({
  documentKey,
  documentPath,
  initialMarkdown,
  aiSettings,
  onOpenSettings,
  onEditorReady,
  onMarkdownChange,
  onError
}: EditorCanvasProps) {
  const reportedRef = useRef(false)
  const docPathRef = useRef<string | null>(documentPath)
  docPathRef.current = documentPath

  const handleImageFile = async (editor: Editor, file: File): Promise<void> => {
    const currentPath = docPathRef.current
    if (!currentPath) {
      onError('请先保存当前文档，再粘贴或拖入本地图片。')
      return
    }
    try {
      const buffer = await file.arrayBuffer()
      const fileName = file.name || `image-${Date.now()}.png`
      const relativePath = await window.litheDesk.importImageFromBuffer(
        currentPath,
        fileName,
        buffer
      )
      const displayUrl = toDisplayImageUrl(relativePath, getDirName(currentPath))
      editor.chain().focus().setImage({ src: displayUrl, alt: fileName }).run()
    } catch (err) {
      onError(err instanceof Error ? err.message : '图片导入失败。')
    }
  }

  const editor = useEditor({
    extensions: createEditorExtensions(),
    content: parseMarkdownToJson(initialMarkdown, getDirName(documentPath)),
    editorProps: {
      attributes: {
        class: 'lithe-prosemirror',
        spellcheck: 'false'
      },
      handlePaste(_view, event) {
        const items = event.clipboardData?.items
        if (!items || !editor) return false
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile()
            if (file) {
              event.preventDefault()
              void handleImageFile(editor, file)
              return true
            }
          }
        }
        return false
      },
      handleDrop(_view, event) {
        const files = event.dataTransfer?.files
        if (!files || files.length === 0 || !editor) return false
        const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'))
        if (imageFile) {
          event.preventDefault()
          void handleImageFile(editor, imageFile)
          return true
        }
        return false
      }
    },
    onUpdate({ editor: updated }) {
      const markdown = serializeJsonToMarkdown(updated.getJSON())
      onMarkdownChange(markdown)
    }
  })

  useEffect(() => {
    if (!editor) return
    onEditorReady(editor)
    if (!reportedRef.current) {
      reportedRef.current = true
      void window.litheDesk.reportEditorReady().catch(() => {
        // Non-fatal metric report
      })
    }
  }, [editor, onEditorReady])

  useEffect(() => {
    if (!editor) return
    const nextJson = parseMarkdownToJson(initialMarkdown, getDirName(documentPath))
    editor.commands.setContent(nextJson, { emitUpdate: false })
    // Only reset editor content when switching documents
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey, editor])

  return (
    <main className="canvas-scroll">
      <article className="paper">
        <EditorContent editor={editor} />
      </article>
      <SelectionAiPopover
        editor={editor}
        aiSettings={aiSettings}
        onOpenSettings={onOpenSettings}
        onError={onError}
      />
    </main>
  )
}
