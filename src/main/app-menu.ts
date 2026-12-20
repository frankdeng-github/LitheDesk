import { Menu, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc'

export function buildAppMenuTemplate(
  onCommand: (command: MenuCommand) => void
): MenuItemConstructorOptions[] {
  return [
    {
      label: '文件',
      submenu: [
        { label: '新建文档', accelerator: 'CmdOrCtrl+N', click: () => onCommand('new-document') },
        { label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: () => onCommand('open-file') },
        { label: '打开文件夹…', accelerator: 'CmdOrCtrl+Shift+O', click: () => onCommand('open-folder') },
        { type: 'separator' },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => onCommand('save') },
        { label: '另存为…', accelerator: 'CmdOrCtrl+Shift+S', click: () => onCommand('save-as') },
        { label: '导出 Word / PDF…', accelerator: 'CmdOrCtrl+Shift+E', click: () => onCommand('open-export') },
        { type: 'separator' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '切换左侧文件栏', accelerator: 'CmdOrCtrl+\\', click: () => onCommand('toggle-sidebar') },
        { label: '切换右侧大纲 / AI', accelerator: 'CmdOrCtrl+Shift+B', click: () => onCommand('toggle-outline') },
        { type: 'separator' },
        { label: '放大', accelerator: 'CmdOrCtrl+=', click: () => onCommand('zoom-in') },
        { label: '缩小', accelerator: 'CmdOrCtrl+-', click: () => onCommand('zoom-out') },
        { label: '重置缩放', accelerator: 'CmdOrCtrl+0', click: () => onCommand('zoom-reset') },
        { label: '切换全屏', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'AI 模型设置…', accelerator: 'CmdOrCtrl+,', click: () => onCommand('open-settings') },
        { label: '检查更新…', click: () => onCommand('check-updates') }
      ]
    }
  ]
}

export function buildAppMenu(onCommand: (command: MenuCommand) => void): Menu {
  return Menu.buildFromTemplate(buildAppMenuTemplate(onCommand))
}
