const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require('electron')
const path = require('node:path')
const { Codex, findFFmpeg } = require('./codex.cjs')
const { Media, intent } = require('./media.cjs')
const { clipboard, nativeImage, protocol } = require('electron')
const { Vault, UserError, check } = require('./storage.cjs')
const { Connectors } = require('./connectors.cjs')
const { pickFiles, pickPhoto } = require('./files.cjs')
const { Preferences } = require('./preferences.cjs')

function registerIPC(entry) {
  const root = app.getPath('userData')
  const home = process.env.CODEX_HOME || path.join(app.getPath('home'), '.codex')
  const updates = new (require('./updates.cjs').Updates)(app, shell)
  void updates.clean().catch(() => {})
  const vault = new Vault(root, safeStorage)
  const connectors = new Connectors(home, vault)
  const preferences = new Preferences(root)
  const media = new Media(preferences, root)
  const codex = new Codex(preferences, connectors, media)
  protocol.handle('pgmedia', request => media.serve(request))
  const valid = event => !event.sender.isDestroyed() && event.senderFrame === event.sender.mainFrame &&
    event.senderFrame?.url === entry && BrowserWindow.fromWebContents(event.sender) !== null

  function handle(channel, fn) {
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        check(valid(event), 'Операция недоступна для этого окна.')
        return { ok: true, data: await fn(event, ...args) }
      } catch (error) {
        const message = error instanceof UserError ? error.message :
          ['EPERM', 'EACCES'].includes(error?.code) ? 'У приложения нет доступа к файлу.' : 'Не удалось выполнить операцию. Проверьте конфигурацию и доступ к файлам.'
        return { ok: false, error: message }
      }
    })
  }
  // Serialize config and secret changes, including across simultaneous windows.
  let mutations = Promise.resolve()
  const queue = fn => {
    const operation = mutations.then(fn)
    mutations = operation.catch(() => {})
    return operation
  }

  handle('updates:version', () => app.getVersion())
  handle('media:ffmpeg', async () => Boolean(await findFFmpeg()))
  handle('media:sources', async () => {
    const { cwd } = await preferences.read()
    const rows = await require('./project.cjs').sources(cwd)
    return rows.map(({ name, size, path, label }) => ({ name, size, path, label }))
  })
  handle('media:demo', async (_, text) => {
    check(typeof text === 'string' && text.length <= 24000)
    const kind = intent({ text })
    if (!kind) return null
    if (kind === 'video') return { text: 'В деморежиме монтаж недоступен. Для сборки MP4 на GPT-6.3 Astra выберите Codex CLI или OpenAI API в настройках.', media: [] }
    const { cwd } = await preferences.read()
    const image = await require('./images.cjs').createImage({ cwd, text, signal: new AbortController().signal, report: () => {} })
    return { text: image.text, media: [await media.ref(cwd, image.file)] }
  })
  handle('media:reveal', async (_, key) => {
    const { file } = await media.verify(key)
    shell.showItemInFolder(file)
  })
  handle('media:copy', async (_, key) => {
    const { file, mime } = await media.verify(key)
    check(mime.startsWith('image/'))
    const image = nativeImage.createFromPath(file)
    check(!image.isEmpty(), 'Не удалось прочитать изображение.')
    clipboard.writeImage(image)
  })
  handle('updates:check', () => updates.check())
  const progress = event => percent => {
    if (valid(event)) event.sender.send('updates:progress', percent)
  }
  handle('updates:prepare', (event, tag) => updates.prepare(tag, progress(event)))
  handle('updates:install', (event, tag, manual) => updates.install(tag, progress(event),
    () => valid(event) && codex.runs.size === 0 && !codex.signingIn, manual === true))
  handle('link:open', async (_, href) => {
    check(typeof href === 'string' && /^https?:\/\//i.test(href) && URL.canParse(href), 'Недопустимый адрес.')
    const url = new URL(href)
    check(['https:', 'http:'].includes(url.protocol) && url.hostname && !url.username && !url.password,
      'Допустимы только веб-ссылки без учётных данных.')
    check(process.platform !== 'win32' || url.href.length <= 2081, 'Адрес слишком длинный для системного браузера Windows.')
    try { await shell.openExternal(url.href) }
    catch { throw new UserError('Не удалось открыть ссылку в браузере.') }
  })
  handle('files:pick', (event, kind, remaining) => pickFiles(BrowserWindow.fromWebContents(event.sender), kind, remaining))
  handle('files:photo', event => pickPhoto(BrowserWindow.fromWebContents(event.sender)))
  handle('preferences:read', () => preferences.read())
  async function setFolder(cwd) {
    const previous = await preferences.read()
    const next = await preferences.setFolder(cwd)
    try { await connectors.syncFolder(next.cwd) }
    catch (error) {
      await preferences.update({ cwd: previous.cwd })
      throw error
    }
    return next
  }
  handle('preferences:folder', async event => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Рабочая папка агентов', properties: ['openDirectory'], defaultPath: (await preferences.read()).cwd,
    })
    if (result.canceled) return preferences.read()
    return queue(() => setFolder(result.filePaths[0]))
  })
  handle('preferences:resetFolder', () => queue(() => setFolder()))
  handle('preferences:model', (_, model, effort) => queue(() => preferences.setModel(model, effort)))
  handle('preferences:imageModel', (_, model) => queue(() => preferences.setImageModel(model)))
  handle('preferences:frames', (_, enabled) => queue(() => preferences.setFrames(enabled)))
  handle('preferences:search', (_, enabled) => queue(() => preferences.setSearch(enabled)))
  handle('skills:read', () => queue(async () => (await preferences.forChat()).skills))
  handle('skills:edit', (_, patch) => queue(() => preferences.editSkill(patch)))
  handle('codex:models', () => codex.models())
  handle('codex:usage', () => codex.usage())
  handle('codex:status', () => codex.status())
  handle('codex:login', () => codex.login())
  handle('codex:chat', (event, request) => codex.chat(event.sender.id, request, progress => {
    if (valid(event)) event.sender.send('codex:progress', progress)
  }))
  ipcMain.on('codex:cancel', (event, id) => {
    if (valid(event) && typeof id === 'string') codex.cancel(event.sender.id, id)
  })
  handle('api:keys', () => vault.flags())
  handle('api:save', (_, key, value) => queue(async () => {
    if (key === 'postmypost' && value === null) {
      const { revision, servers } = await connectors.read()
      const post = servers.find(s => s.kind === 'postmypost' && s.enabled)
      if (post) await connectors.edit(revision, { op: 'toggle', name: post.name, enabled: false })
    }
    return vault.set(key, value)
  }))
  handle('analytics:collect', () => queue(async () => {
    const settings = await preferences.forChat()
    settings.servers = (await connectors.read()).servers
    return require('./analytics.cjs').collect(settings, vault)
  }))
  handle('mcp:list', async () => ({ ...await connectors.read(), cwd: (await preferences.read()).cwd }))
  handle('mcp:edit', (_, revision, patch) => queue(async () => {
    const { cwd } = await preferences.read()
    if (patch?.op === 'save' && patch.server?.kind === 'files') patch.server.folder = cwd
    if (patch?.op === 'toggle' && patch.name === 'pagrysha_filesystem' && patch.enabled) {
      const server = (await connectors.read()).servers.find(s => s.kind === 'files')
      if (server) patch = { op: 'save', server: { ...server, folder: cwd, enabled: true } }
    }
    return { ...await connectors.edit(revision, patch), cwd }
  }))
  handle('gmail:login', async () => {
    const server = (await connectors.read()).servers.find(s => s.kind === 'gmail')
    await require('./gmail.cjs').login(server, url => shell.openExternal(url))
    return { ...await connectors.read(), cwd: (await preferences.read()).cwd }
  })
  handle('mcp:choose', async (event, kind) => {
    if (kind === 'token') {
      const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
        title: 'Отдельный токен Gmail', defaultPath: 'gmail-token.json', filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      return result.canceled ? null : result.filePath
    }
    check(kind === 'file' || kind === 'folder')
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), kind === 'file' ? {
      title: 'Выберите файл Google OAuth', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }],
    } : { title: 'Выберите папку базы знаний', properties: ['openDirectory'] })
    return result.canceled ? null : result.filePaths[0]
  })
  app.on('browser-window-created', (_, window) => {
    const id = window.webContents.id
    window.webContents.once('destroyed', () => codex.cancel(id))
    window.webContents.on('did-start-navigation', (_event, _url, sameDocument, mainFrame) => {
      if (mainFrame && !sameDocument) codex.cancel(id)
    })
  })
  app.on('before-quit', () => codex.dispose())
}
module.exports = { registerIPC }
