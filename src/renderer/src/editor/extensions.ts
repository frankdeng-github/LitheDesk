import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import type { AnyExtension } from '@tiptap/core'
import { createMarkdownExtensions } from './markdown-codec'

export function createEditorExtensions(): AnyExtension[] {
  return [
    ...createMarkdownExtensions(),
    Typography,
    Placeholder.configure({
      placeholder: '开始写作，或直接粘贴图片…'
    })
  ]
}
