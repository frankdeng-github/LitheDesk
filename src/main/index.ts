import { promises as fs } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import { IPC_CHANNELS, type MenuCommand, type StartupMetrics } from '@shared/ipc'
import { createAiService, type AiService } from './ai-service'
import { registerAssetProtocol, registerAssetSchemePrivileged } from './asset-protocol'
import { registerIpcHandlers } from './ipc-handlers'
import { loadAppSettings } from './metadata-store'
import { installOfflineGuard } from './offline-guard'
import { createReferenceManager } from './reference-service'

const mainStartEpochMs = Date.now()

if (process.env.LITHEDESK_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.LITHEDESK_USER_DATA_DIR))
}

registerAssetSchemePrivileged()

let mainWindow: BrowserWindow | null = null
let activeAiService: AiService | null = null
const allowedAssetRoots = new Set<string>()
const metrics: StartupMetrics = {
  appStartMs: mainStartEpochMs,
  windowCreatedMs: null,
  editorReadyMs: null,
  coldStartMs: null,
  rssBytes: process.memoryUsage().rss,
  lastAtomicSaveMs: null
}

function sendMenuCommand(command: MenuCommand): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(IPC_CHANNELS.MENU_COMMAND, command)
}

function buildAppMenu(): Menu {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        { label: 'New Document', accelerator: 'CmdOrCtrl+N', click: () => sendMenuCommand('new-document') },
        { label: 'Open File...', accelerator: 'CmdOrCtrl+O', click: () => sendMenuCommand('open-file') },
        { label: 'Open Folder...', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendMenuCommand('open-folder') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendMenuCommand('save') },
        { label: 'Save As...', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenuCommand('save-as') },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+B', click: () => sendMenuCommand('toggle-sidebar') },
        { label: 'Source Mode', accelerator: 'CmdOrCtrl+/', click: () => sendMenuCommand('toggle-source-mode') },
        { label: 'Focus Mode', accelerator: 'F8', click: () => sendMenuCommand('toggle-focus-mode') },
        { label: 'Typewriter Mode', accelerator: 'F9', click: () => sendMenuCommand('toggle-typewriter-mode') },
        { type: 'separator' },
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: () => sendMenuCommand('open-settings') }
      ]
    }
  ]

  return Menu.buildFromTemplate(template)
}

function isAllowedRendererNavigation(targetUrl: string): boolean {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl && targetUrl.startsWith(devUrl)) {
    return true
  }
  return targetUrl.startsWith('file://')
}

async function runSmokeCaptureAndExit(): Promise<void> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    app.exit(1)
    return
  }

  const screenshots: string[] = []
  const screenshotDir = process.env.LITHEDESK_SMOKE_SCREENSHOT_DIR
  if (screenshotDir) {
    const resolvedDir = path.resolve(screenshotDir)
    await fs.mkdir(resolvedDir, { recursive: true })
    // Allow one frame for fonts/layout to settle.
    await new Promise((resolve) => setTimeout(resolve, 200))
    const image = await mainWindow.webContents.capturePage()
    const lightPath = path.join(resolvedDir, 'phase1-light.png')
    await fs.writeFile(lightPath, image.toPNG())
    screenshots.push(lightPath)
  }

  const settings = await loadAppSettings(app.getPath('userData'))
  const summary = {
    coldStartMs: metrics.coldStartMs,
    rssBytes: process.memoryUsage().rss,
    offlineLock: settings.offlineLock,
    screenshots
  }
  process.stdout.write(`LITHEDESK_SMOKE_OK ${JSON.stringify(summary)}\n`)
  app.quit()
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: false,
    backgroundColor: '#fafafa',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  metrics.windowCreatedMs = Date.now()

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedRendererNavigation(url)) {
      event.preventDefault()
    }
  })

  win.on('ready-to-show', () => {
    const silentSmoke =
      process.env.LITHEDESK_SMOKE_TEST === '1' && !process.env.LITHEDESK_SMOKE_SCREENSHOT_DIR
    if (!win.isDestroyed() && !silentSmoke) {
      win.show()
    }
  })

  win.on('closed', () => {
    activeAiService?.abortAll()
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData')
  const draftsDir = path.join(userDataDir, 'drafts')
  const settings = await loadAppSettings(userDataDir)

  if (settings.lastWorkspacePath) {
    allowedAssetRoots.add(path.resolve(settings.lastWorkspacePath))
  }

  const offlineGuard = installOfflineGuard(settings.offlineLock, settings.allowLan)
  const aiService = createAiService({ checkUrl: (url) => offlineGuard.checkUrl(url) })
  activeAiService = aiService
  const referenceManager = createReferenceManager()
  const bundledFontsDir = path.join(app.getAppPath(), 'resources', 'fonts')
  registerAssetProtocol(() => Array.from(allowedAssetRoots))

  registerIpcHandlers({
    userDataDir,
    draftsDir,
    bundledFontsDir,
    getMainWindow: () => mainWindow,
    offlineGuard,
    aiService,
    referenceManager,
    allowedAssetRoots,
    metrics,
    onEditorReady: () => {
      if (process.env.LITHEDESK_SMOKE_TEST === '1') {
        void runSmokeCaptureAndExit()
      }
    }
  })

  Menu.setApplicationMenu(buildAppMenu())
  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  activeAiService?.abortAll()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
