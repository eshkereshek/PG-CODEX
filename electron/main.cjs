const { app, BrowserWindow, Menu, ipcMain, session, net, protocol } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { registerIPC } = require('./ipc.cjs')

const isMac = process.platform === 'darwin'
const dev = !app.isPackaged && process.env.PAGRYSHA_DEV_URL === 'http://127.0.0.1:5173/'
const entry = dev ? process.env.PAGRYSHA_DEV_URL : 'pagrysha://app/index.html'
const dist = path.join(__dirname, '..', 'dist')

protocol.registerSchemesAsPrivileged([{
  scheme: 'pagrysha',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}, {
  scheme: 'pgmedia',
  privileges: { standard: true, secure: true, stream: true },
}])

function createWindow() {
  const win = new BrowserWindow({
    title: 'Pagrysha Codex',
    width: 1280, height: 852, minWidth: 390, minHeight: 610,
    backgroundColor: '#171714',
    show: false,
    icon: path.join(__dirname, '..', dev ? 'build' : 'dist', 'icon.png'),
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? { trafficLightPosition: { x: 20, y: 17 } } : { frame: false }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => { if (url !== entry) event.preventDefault() })
  const notifySize = () => win.webContents.send('maximized', win.isMaximized())
  win.on('maximize', notifySize)
  win.on('unmaximize', notifySize)
  win.once('ready-to-show', () => win.show())
  if (isMac && app.isPackaged) win.webContents.once('did-finish-load', () => {
    void require(path.join(process.resourcesPath, 'scripts/mac-update.cjs')).confirmLaunch().catch(() => {})
  })
  if (dev) win.webContents.once('did-finish-load', () => console.log('Pagrysha Codex dev window loaded:', entry))
  win.loadURL(entry)
}

app.whenReady().then(() => {
  registerIPC(entry)
  protocol.handle('pagrysha', request => {
    const url = new URL(request.url)
    const file = path.resolve(dist, '.' + decodeURIComponent(url.pathname))
    if (url.hostname !== 'app' || !file.startsWith(dist + path.sep)) {
      return new Response(null, { status: 404 })
    }
    return net.fetch(pathToFileURL(file).href)
  })
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const audio = permission === 'media' && details.mediaTypes?.every(type => type === 'audio')
    callback(Boolean(contents?.getURL() === entry && audio))
  })
  ipcMain.on('window-action', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || event.senderFrame?.url !== entry) return
    if (action === 'minimize') win.minimize()
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (action === 'close') win.close()
  })
  if (!isMac) Menu.setApplicationMenu(null)
  else Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]))
  createWindow()
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
})
app.on('window-all-closed', () => { if (!isMac) app.quit() })
