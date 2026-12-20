import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it } from 'vitest'
import type { MenuCommand } from '@shared/ipc'
import { buildAppMenuTemplate } from '../src/main/app-menu'

function collectNonSeparatorItems(
  items: MenuItemConstructorOptions[]
): MenuItemConstructorOptions[] {
  const result: MenuItemConstructorOptions[] = []
  for (const item of items) {
    if (item.type === 'separator') continue
    result.push(item)
    if (Array.isArray(item.submenu)) {
      result.push(...collectNonSeparatorItems(item.submenu))
    }
  }
  return result
}

describe('buildAppMenuTemplate', () => {
  it('uses Chinese labels for every top-level menu and every submenu item', () => {
    const template = buildAppMenuTemplate(() => {})
    expect(template.map((item) => item.label)).toEqual(['文件', '编辑', '视图'])

    const allItems = collectNonSeparatorItems(template)
    expect(allItems.length).toBeGreaterThan(0)
    for (const item of allItems) {
      expect(typeof item.label).toBe('string')
      expect(item.label).toMatch(/\p{Script=Han}/u)
    }
  })

  it('dispatches expected menu commands when clicked', () => {
    const received: MenuCommand[] = []
    const template = buildAppMenuTemplate((cmd) => received.push(cmd))
    const allItems = collectNonSeparatorItems(template)

    const clickByLabel = (label: string) => {
      const found = allItems.find((item) => item.label === label)
      expect(found, `missing menu item: ${label}`).toBeDefined()
      found?.click?.({} as never, undefined, {} as never)
    }

    clickByLabel('新建文档')
    clickByLabel('打开文件…')
    clickByLabel('打开文件夹…')
    clickByLabel('保存')
    clickByLabel('另存为…')
    clickByLabel('导出 Word / PDF…')
    clickByLabel('切换左侧文件栏')
    clickByLabel('切换右侧大纲 / AI')
    clickByLabel('放大')
    clickByLabel('缩小')
    clickByLabel('重置缩放')
    clickByLabel('AI 模型设置…')
    clickByLabel('检查更新…')

    expect(received).toEqual([
      'new-document',
      'open-file',
      'open-folder',
      'save',
      'save-as',
      'open-export',
      'toggle-sidebar',
      'toggle-outline',
      'zoom-in',
      'zoom-out',
      'zoom-reset',
      'open-settings',
      'check-updates'
    ])
  })
})
