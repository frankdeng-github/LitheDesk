import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { AiModelContextInfo, AiSettings, ReferenceDocSummary } from '@shared/ipc'
import { AiChatPane } from './AiChatPane'

interface HeadingItem {
  level: number
  text: string
  pos: number
}

interface RightOutlinePaneProps {
  editor: Editor | null
  documentContent: string
  aiSettings: AiSettings | null
  modelContextInfo: AiModelContextInfo | null
  references: ReferenceDocSummary[]
  onOpenSettings: () => void
  onQuickChangeContextWindow: (tokens: number | null) => void
  onError: (message: string) => void
}

type RightTab = 'outline' | 'chat'

function extractHeadings(editor: Editor): HeadingItem[] {
  const items: HeadingItem[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const text = node.textContent.trim()
      if (text) {
        items.push({
          level: Number(node.attrs.level) || 1,
          text,
          pos
        })
      }
    }
  })
  return items
}

export function RightOutlinePane({
  editor,
  documentContent,
  aiSettings,
  modelContextInfo,
  references,
  onOpenSettings,
  onQuickChangeContextWindow,
  onError
}: RightOutlinePaneProps) {
  const [activeTab, setActiveTab] = useState<RightTab>('outline')
  const [headings, setHeadings] = useState<HeadingItem[]>([])

  useEffect(() => {
    if (!editor) {
      setHeadings([])
      return
    }
    const update = () => setHeadings(extractHeadings(editor))
    update()
    editor.on('update', update)
    return () => {
      editor.off('update', update)
    }
  }, [editor])

  const jumpToHeading = (pos: number) => {
    if (!editor) return
    editor.chain().focus().setTextSelection(pos + 1).run()
    try {
      const coords = editor.view.nodeDOM(pos)
      if (coords instanceof HTMLElement) {
        coords.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    } catch {
      // Fallback: selection focus already moved cursor
    }
  }

  return (
    <aside
      className={`outline-pane ${activeTab === 'chat' ? 'outline-pane--chat' : ''}`}
      aria-label={activeTab === 'outline' ? '文档大纲' : 'AI 对话'}
    >
      <div className="outline-header" role="tablist" aria-label="右侧面板切换">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'outline'}
          className={`outline-tab ${activeTab === 'outline' ? 'outline-tab--active' : ''}`}
          onClick={() => setActiveTab('outline')}
        >
          大纲
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          className={`outline-tab ${activeTab === 'chat' ? 'outline-tab--active' : ''}`}
          onClick={() => setActiveTab('chat')}
        >
          AI 对话
        </button>
      </div>

      {activeTab === 'outline' ? (
        <div className="outline-list">
          {headings.length === 0 ? (
            <div className="outline-empty">暂无标题，输入 # 标题 即可生成大纲</div>
          ) : (
            headings.map((item, idx) => (
              <button
                key={`${item.pos}-${idx}`}
                type="button"
                className={`outline-item outline-item--h${Math.min(3, item.level)}`}
                onClick={() => jumpToHeading(item.pos)}
                title={item.text}
              >
                {item.text}
              </button>
            ))
          )}
        </div>
      ) : (
        <AiChatPane
          editor={editor}
          documentContent={documentContent}
          aiSettings={aiSettings}
          modelContextInfo={modelContextInfo}
          references={references}
          onOpenSettings={onOpenSettings}
          onQuickChangeContextWindow={onQuickChangeContextWindow}
          onError={onError}
        />
      )}
    </aside>
  )
}
