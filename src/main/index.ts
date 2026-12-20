import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, Menu } from 'electron'
import { IPC_CHANNELS, type MenuCommand, type StartupMetrics } from '@shared/ipc'
import { createAiService, type AiService } from './ai-service'
import { buildAppMenu } from './app-menu'
import { registerAssetProtocol, registerAssetSchemePrivileged } from './asset-protocol'
import { registerIpcHandlers } from './ipc-handlers'
import { loadAppSettings } from './metadata-store'
import { installOfflineGuard } from './offline-guard'
import { createReferenceManager } from './reference-service'
import { createUpdateService, type UpdateService } from './update-service'

const mainStartEpochMs = Date.now()

if (process.env.LITHEDESK_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.LITHEDESK_USER_DATA_DIR))
}

registerAssetSchemePrivileged()

let mainWindow: BrowserWindow | null = null
let activeAiService: AiService | null = null
let activeUpdateService: UpdateService | null = null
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
    activeUpdateService?.abortDownload()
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
  const docxPreviewCacheDir = path.join(os.tmpdir(), 'lithedesk-docx-preview')
  allowedAssetRoots.add(path.resolve(docxPreviewCacheDir))
  const settings = await loadAppSettings(userDataDir)

  if (settings.lastWorkspacePath) {
    allowedAssetRoots.add(path.resolve(settings.lastWorkspacePath))
  }

  const offlineGuard = installOfflineGuard(settings.offlineLock, settings.allowLan)
  const aiService = createAiService({ checkUrl: (url) => offlineGuard.checkUrl(url) })
  activeAiService = aiService
  const referenceManager = createReferenceManager()
  const updateService = createUpdateService({
    currentVersion: app.getVersion(),
    getDownloadsDir: () => app.getPath('downloads'),
    isOfflineLockEnabled: () => offlineGuard.getStats().enabled,
    isPackaged: () => app.isPackaged,
    getExecPath: () => process.execPath,
    getAppImagePath: () => process.env.APPIMAGE || null,
    onProgress: (event) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.UPDATE_DOWNLOAD_PROGRESS, event)
      }
    }
  })
  activeUpdateService = updateService
  const bundledFontsDir = path.join(app.getAppPath(), 'resources', 'fonts')
  registerAssetProtocol(() => Array.from(allowedAssetRoots))

  registerIpcHandlers({
    userDataDir,
    draftsDir,
    docxPreviewCacheDir,
    bundledFontsDir,
    getMainWindow: () => mainWindow,
    offlineGuard,
    aiService,
    referenceManager,
    updateService,
    allowedAssetRoots,
    metrics,
    onEditorReady: () => {
      if (process.env.LITHEDESK_SMOKE_TEST === '1') {
        void runSmokeCaptureAndExit()
      }
    }
  })

  Menu.setApplicationMenu(buildAppMenu(sendMenuCommand))
  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  activeAiService?.abortAll()
  activeUpdateService?.abortDownload()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
