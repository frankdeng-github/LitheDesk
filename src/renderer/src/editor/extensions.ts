import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import { Extension, type AnyExtension } from '@tiptap/core'
import { createMarkdownExtensions } from './markdown-codec'

export const ChineseParagraphIndent = Extension.create({
  name: 'chineseParagraphIndent',

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive('tableCell') || this.editor.isActive('tableHeader')) {
          return false
        }
        if (this.editor.isActive('listItem')) {
          return this.editor.commands.sinkListItem('listItem')
        }
        if (this.editor.isActive('codeBlock')) {
          return this.editor.commands.insertContent('  ')
        }
        if (this.editor.isActive('paragraph')) {
          return this.editor.commands.insertContent('\u3000\u3000')
        }
        return false
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('listItem')) {
          return this.editor.commands.liftListItem('listItem')
        }
        if (!this.editor.isActive('paragraph')) {
          return false
        }
        const { state, view } = this.editor
        const { $from, empty } = state.selection
        if (!empty) {
          return false
        }
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
        let deleteCount = 0
        if (textBefore.endsWith('\u3000\u3000') || textBefore.endsWith('  ')) {
          deleteCount = 2
        } else if (textBefore.endsWith('\u3000')) {
          deleteCount = 1
        }
        if (deleteCount === 0) {
          return false
        }
        view.dispatch(state.tr.delete($from.pos - deleteCount, $from.pos))
        return true
      }
    }
  }
})

export function createEditorExtensions(): AnyExtension[] {
  return [
    ...createMarkdownExtensions(),
    Typography,
    ChineseParagraphIndent,
    Placeholder.configure({
      placeholder: '开始写作，或直接粘贴图片…'
    })
  ]
}
