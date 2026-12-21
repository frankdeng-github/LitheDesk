import { useEffect, useReducer } from 'react'
import type { Editor } from '@tiptap/react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Columns,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Redo2,
  Rows,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Undo2
} from 'lucide-react'
import {
  EDITOR_FONT_PRESETS,
  parseLocalFontFamily,
  toLocalFontSelection,
  type EditorFontSelection,
  type LocalFontInfo
} from '@shared/editor-fonts'
import { getActiveTextAlign } from '../../editor/text-align-extension'

interface ToolbarProps {
  editor: Editor | null
  fontFamily: EditorFontSelection
  localFonts: readonly LocalFontInfo[]
  onChangeFontFamily: (next: EditorFontSelection) => void
  onInsertImage: () => void
}

export function Toolbar({
  editor,
  fontFamily,
  localFonts,
  onChangeFontFamily,
  onInsertImage
}: ToolbarProps) {
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0)

  useEffect(() => {
    if (!editor) return
    const sync = () => forceUpdate()
    editor.on('selectionUpdate', sync)
    editor.on('transaction', sync)
    return () => {
      editor.off('selectionUpdate', sync)
      editor.off('transaction', sync)
    }
  }, [editor])

  if (!editor) {
    return <div className="toolbar" aria-label="格式工具栏" />
  }

  const inTable = editor.isActive('table')
  const activeAlign = getActiveTextAlign(editor)

  return (
    <div className="toolbar" role="toolbar" aria-label="格式工具栏">
      <button
        type="button"
        className={`icon-btn ${editor.isActive('paragraph') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().setParagraph().run()}
        title="正文"
      >
        <Pilcrow size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('heading', { level: 1 }) ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        title="标题 1"
      >
        <Heading1 size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('heading', { level: 2 }) ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        title="标题 2"
      >
        <Heading2 size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('heading', { level: 3 }) ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        title="标题 3"
      >
        <Heading3 size={14} />
      </button>

      <div className="toolbar-sep" />

      <button
        type="button"
        className={`icon-btn ${editor.isActive('bold') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="加粗"
      >
        <Bold size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('italic') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="斜体"
      >
        <Italic size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('strike') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="删除线"
      >
        <Strikethrough size={14} />
      </button>

      <div className="toolbar-sep" />

      <button
        type="button"
        className={`icon-btn ${activeAlign === 'left' ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().setTextAlign('left').run()}
        title="左对齐 (Ctrl+L)"
        aria-label="左对齐"
        aria-pressed={activeAlign === 'left'}
      >
        <AlignLeft size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${activeAlign === 'center' ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleTextAlign('center').run()}
        title="居中对齐 (Ctrl+E)"
        aria-label="居中对齐"
        aria-pressed={activeAlign === 'center'}
      >
        <AlignCenter size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${activeAlign === 'right' ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleTextAlign('right').run()}
        title="右对齐 (Ctrl+R)"
        aria-label="右对齐"
        aria-pressed={activeAlign === 'right'}
      >
        <AlignRight size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${activeAlign === 'justify' ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleTextAlign('justify').run()}
        title="两端对齐 (Ctrl+J)"
        aria-label="两端对齐"
        aria-pressed={activeAlign === 'justify'}
      >
        <AlignJustify size={14} />
      </button>

      <div className="toolbar-sep" />

      <button
        type="button"
        className={`icon-btn ${editor.isActive('bulletList') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        title="无序列表"
      >
        <List size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('orderedList') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        title="有序列表"
      >
        <ListOrdered size={14} />
      </button>
      <button
        type="button"
        className={`icon-btn ${editor.isActive('blockquote') ? 'icon-btn--active' : ''}`}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        title="引用"
      >
        <Quote size={14} />
      </button>

      <div className="toolbar-sep" />

      <button
        type="button"
        className="icon-btn"
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
        title="插入表格"
      >
        <Table2 size={14} />
      </button>
      {inTable && (
        <>
          <button
            type="button"
            className="icon-btn"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            title="下方插入行"
          >
            <Rows size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            title="右侧插入列"
          >
            <Columns size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => editor.chain().focus().deleteTable().run()}
            title="删除表格"
          >
            <Trash2 size={14} />
          </button>
        </>
      )}

      <button
        type="button"
        className="icon-btn"
        onClick={onInsertImage}
        title="插入本地图片"
      >
        <ImagePlus size={14} />
      </button>

      <div className="toolbar-sep" />

      <button
        type="button"
        className="icon-btn"
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
        title="撤销"
      >
        <Undo2 size={14} />
      </button>
      <button
        type="button"
        className="icon-btn"
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
        title="重做"
      >
        <Redo2 size={14} />
      </button>

      <div className="toolbar-sep" />

      <label className="toolbar-font-wrap" title="切换编辑字体">
        <Type size={13} aria-hidden="true" />
        <select
          className="toolbar-font-select"
          name="editor-font-family"
          aria-label="切换编辑字体"
          value={fontFamily}
          onChange={(e) => onChangeFontFamily(e.target.value as EditorFontSelection)}
        >
          <optgroup label="推荐预设">
            {EDITOR_FONT_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </optgroup>
          {(localFonts.length > 0 || parseLocalFontFamily(fontFamily)) && (
            <optgroup label="本机已安装字体">
              {parseLocalFontFamily(fontFamily) &&
                !localFonts.some((f) => toLocalFontSelection(f.family) === fontFamily) && (
                  <option value={fontFamily}>
                    {parseLocalFontFamily(fontFamily)}
                  </option>
                )}
              {localFonts.map((font) => {
                const value = toLocalFontSelection(font.family)
                return (
                  <option key={value} value={value}>
                    {font.label}
                  </option>
                )
              })}
            </optgroup>
          )}
        </select>
      </label>
    </div>
  )
}
