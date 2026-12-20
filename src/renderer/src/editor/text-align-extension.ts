import { Extension, type Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'

export type TextAlignment = 'left' | 'center' | 'right' | 'justify'

const VALID_ALIGNMENTS = new Set<TextAlignment>(['left', 'center', 'right', 'justify'])

export function isValidTextAlignment(value: unknown): value is TextAlignment {
  return typeof value === 'string' && VALID_ALIGNMENTS.has(value as TextAlignment)
}

function normalizeAttrAlign(raw: unknown): TextAlignment | null {
  if (typeof raw !== 'string') return null
  const lower = raw.trim().toLowerCase()
  return isValidTextAlignment(lower) ? lower : null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    litheTextAlign: {
      setTextAlign: (alignment: TextAlignment) => ReturnType
      toggleTextAlign: (alignment: TextAlignment) => ReturnType
      unsetTextAlign: () => ReturnType
    }
  }
}

export function getActiveTextAlign(editor: Editor): TextAlignment {
  const { selection } = editor.state
  if (selection instanceof NodeSelection && selection.node.type.name === 'image') {
    const align = normalizeAttrAlign(selection.node.attrs.textAlign)
    return align === 'left' || align === 'right' ? align : 'center'
  }

  const { $from } = selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
      const innerPara = $from.parent
      if (innerPara.type.name === 'paragraph' && innerPara.attrs.textAlign === 'justify') {
        return 'justify'
      }
      const cellAlign = normalizeAttrAlign(node.attrs.align)
      if (cellAlign === 'center' || cellAlign === 'right' || cellAlign === 'left') {
        return cellAlign
      }
      return 'left'
    }
    if (node.type.name === 'heading' || node.type.name === 'paragraph') {
      const align = normalizeAttrAlign(node.attrs.textAlign)
      return align ?? 'left'
    }
  }
  return 'left'
}

export const LitheTextAlign = Extension.create({
  name: 'litheTextAlign',

  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'paragraph'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) =>
              normalizeAttrAlign(element.style.textAlign || element.getAttribute('align')),
            renderHTML: (attributes) => {
              const align = normalizeAttrAlign(attributes.textAlign)
              if (!align || align === 'left') return {}
              return { style: `text-align: ${align}` }
            }
          }
        }
      },
      {
        types: ['image'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) => {
              const align = normalizeAttrAlign(element.getAttribute('data-align'))
              return align === 'left' || align === 'right' ? align : null
            },
            renderHTML: (attributes) => {
              const align = normalizeAttrAlign(attributes.textAlign)
              if (align === 'left' || align === 'right') {
                return { 'data-align': align }
              }
              return {}
            }
          }
        }
      }
    ]
  },

  addCommands() {
    return {
      setTextAlign:
        (alignment: TextAlignment) =>
        ({ state, tr, dispatch }) => {
          const { selection, doc } = state
          const { from, to, $from } = selection

          // 1. NodeSelection on an image
          if (selection instanceof NodeSelection && selection.node.type.name === 'image') {
            const imgAlign = alignment === 'justify' ? 'center' : alignment
            const stored = imgAlign === 'center' ? null : imgAlign
            if (dispatch) {
              tr.setNodeMarkup(from, undefined, {
                ...selection.node.attrs,
                textAlign: stored
              })
              dispatch(tr)
            }
            return true
          }

          // 2. Inside a table cell/header -> align column(s) via TableKit `align` attr
          let tableDepth = -1
          for (let d = $from.depth; d > 0; d--) {
            if ($from.node(d).type.name === 'table') {
              tableDepth = d
              break
            }
          }

          if (tableDepth > 0) {
            const tableNode = $from.node(tableDepth)
            const tablePos = $from.before(tableDepth)
            const targetCols = new Set<number>()

            tableNode.forEach((rowNode, rowOffset) => {
              const rowStart = tablePos + 1 + rowOffset
              let colIdx = 0
              rowNode.forEach((cellNode, cellOffset) => {
                const colspan = Math.max(1, Number(cellNode.attrs.colspan) || 1)
                const cellStart = rowStart + 1 + cellOffset
                const cellEnd = cellStart + cellNode.nodeSize
                if (cellEnd > from && cellStart <= to) {
                  for (let c = 0; c < colspan; c++) {
                    targetCols.add(colIdx + c)
                  }
                }
                colIdx += colspan
              })
            })

            if (targetCols.size === 0) return false

            if (dispatch) {
              tableNode.forEach((rowNode, rowOffset) => {
                const rowStart = tablePos + 1 + rowOffset
                let colIdx = 0
                rowNode.forEach((cellNode, cellOffset) => {
                  const colspan = Math.max(1, Number(cellNode.attrs.colspan) || 1)
                  let hits = false
                  for (let c = 0; c < colspan; c++) {
                    if (targetCols.has(colIdx + c)) {
                      hits = true
                      break
                    }
                  }
                  if (hits) {
                    const cellStart = rowStart + 1 + cellOffset
                    if (alignment === 'justify') {
                      tr.setNodeMarkup(cellStart, undefined, {
                        ...cellNode.attrs,
                        align: null
                      })
                      cellNode.forEach((child, childOffset) => {
                        if (child.type.name === 'paragraph') {
                          tr.setNodeMarkup(cellStart + 1 + childOffset, undefined, {
                            ...child.attrs,
                            textAlign: 'justify'
                          })
                        }
                      })
                    } else {
                      tr.setNodeMarkup(cellStart, undefined, {
                        ...cellNode.attrs,
                        align: alignment
                      })
                      cellNode.forEach((child, childOffset) => {
                        if (child.type.name === 'paragraph' && child.attrs.textAlign) {
                          tr.setNodeMarkup(cellStart + 1 + childOffset, undefined, {
                            ...child.attrs,
                            textAlign: null
                          })
                        }
                      })
                    }
                  }
                  colIdx += colspan
                })
              })
              dispatch(tr)
            }
            return true
          }

          // 3. Regular headings, paragraphs, and inline images intersecting selection
          let changed = false
          doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name === 'image') {
              const imgAlign = alignment === 'justify' ? 'center' : alignment
              const stored = imgAlign === 'center' ? null : imgAlign
              if (node.attrs.textAlign !== stored) {
                if (dispatch) {
                  tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: stored })
                }
                changed = true
              }
              return false
            }
            if (node.type.name === 'paragraph' || node.type.name === 'heading') {
              const stored = alignment === 'left' ? null : alignment
              if (node.attrs.textAlign !== stored) {
                if (dispatch) {
                  tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: stored })
                }
                changed = true
              }
              return false
            }
            return true
          })

          if (changed && dispatch) {
            dispatch(tr)
          }
          return true
        },

      toggleTextAlign:
        (alignment: TextAlignment) =>
        ({ editor, commands }) => {
          const { selection } = editor.state
          if (selection instanceof NodeSelection && selection.node.type.name === 'image') {
            if (alignment === 'center' || alignment === 'justify') {
              return commands.setTextAlign('center')
            }
            const current = normalizeAttrAlign(selection.node.attrs.textAlign) ?? 'center'
            return commands.setTextAlign(current === alignment ? 'center' : alignment)
          }

          if (alignment === 'left') {
            return commands.setTextAlign('left')
          }
          const current = getActiveTextAlign(editor)
          return commands.setTextAlign(current === alignment ? 'left' : alignment)
        },

      unsetTextAlign:
        () =>
        ({ commands }) => {
          return commands.setTextAlign('left')
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-l': () => this.editor.commands.setTextAlign('left'),
      'Mod-e': () => this.editor.commands.toggleTextAlign('center'),
      'Mod-r': () => this.editor.commands.toggleTextAlign('right'),
      'Mod-j': () => this.editor.commands.toggleTextAlign('justify')
    }
  }
})
