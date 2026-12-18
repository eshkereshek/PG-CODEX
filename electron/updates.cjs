const path = require('node:path')
const fs = require('node:fs/promises')
const { createHash, randomUUID } = require('node:crypto')
const { createReadStream } = require('node:fs')
const { spawn } = require('node:child_process')
const { check, UserError } = require('./storage.cjs')

const repo = 'eshkereshek/PG-CODEX'
const endpoint = 'https://api.github.com/repos/' + repo + '/releases/latest'
const headers = { 'User-Agent': 'Pagrysha-Codex', Accept: 'application/vnd.github+json' }

function newer(tag, current) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return false
  const local = current.split('.').map(Number)
  for (const [i, n] of tag.slice(1).split('.').map(Number).entries()) {
    if (n !== local[i]) return n > local[i]
  }
  return false
}

async function verified(file, asset) {
  const stat = await fs.lstat(file).catch(() => null)
  if (!stat?.isFile() || stat.size !== asset.size || stat.nlink !== 1) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return 'sha256:' + hash.digest('hex') === asset.digest
}

function runInstaller(exe) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ['/S', '--updated', '--force-run'], {
      detached: true, windowsHide: true, stdio: 'ignore', shell: false,
    })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}

class Updates {
  constructor(app, shell, platform = process.platform) {
    this.app = app
    this.shell = shell
    this.platform = platform
    this.cache = path.join(app.getPath('userData'), 'updates')
    this.runInstaller = runInstaller
  }
  async canRestart() {
    if (!this.app.isPackaged) return false
    const exe = this.app.getPath('exe')
    if (this.platform === 'win32') {
      const uninstaller = path.join(path.dirname(exe), 'Uninstall Pagrysha Codex.exe')
      return (await fs.lstat(uninstaller).catch(() => null))?.isFile() === true
    }
    if (this.platform === 'darwin' && process.platform === 'darwin') {
      this.mac = require(path.join(process.resourcesPath, 'scripts/mac-update.cjs'))
      return Boolean(await this.mac.destination())
    }
    return false
  }
  async check() {
    check(!this.busy, 'Дождитесь окончания загрузки.')
    this.busy = true
    try { return await this.latest() }
    finally { this.busy = false }
  }
  async latest() {
    this.asset = undefined
    const current = this.app.getVersion()
    const result = await fetch(endpoint, { headers, signal: AbortSignal.timeout(15000) })
      .catch(() => { throw new UserError('Не удалось связаться с GitHub. Проверьте подключение.') })
    if (result.status === 404) return { current, available: false, note: 'На GitHub пока нет опубликованных версий.' }
    check(result.ok, 'GitHub временно недоступен. Повторите проверку позже.')
    const { tag_name: tag, body, assets, draft, prerelease } = await result.json()
    const available = !draft && !prerelease && newer(tag, current)
    if (available) {
      const ext = this.platform === 'win32' ? 'win-x64.exe' : 'mac-arm64.dmg'
      const name = 'Pagrysha-Codex-' + tag.slice(1) + '-' + ext
      const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + name
      const item = assets?.find(a => a.name === name && a.browser_download_url === url && a.state === 'uploaded')
      if (item && ['win32','darwin'].includes(this.platform) && /^sha256:[0-9a-f]{64}$/.test(item.digest)
        && item.size > 0 && item.size < 1024 ** 3) {
        this.asset = { tag, name, url, digest: item.digest, size: item.size, restart: await this.canRestart() }
      }
    }
    return { current, tag, available, ready: Boolean(this.asset), restart: this.asset?.restart,
      size: this.asset?.size, notes: body?.slice(0, 8000) || '' }
  }

  // A download can be started by the startup check. Only an explicit install
  // request may hand a verified file to the OS or close the application.
  async prepare(tag, progress = () => {}) {
    const asset = this.asset
    check(asset && tag === asset.tag && !this.busy, 'Повторите проверку обновлений.')
    this.busy = true
    try { await this.stage(asset, progress) }
    finally { this.busy = false }
  }

  async stage(asset, progress) {
    const file = path.join(this.cache, asset.name)
    const temp = path.join(this.cache, randomUUID() + '.part')
    try {
      await fs.mkdir(this.cache, { recursive: true, mode: 0o700 })
      check((await fs.lstat(this.cache)).isDirectory(), 'Папка обновлений недоступна.')
      if (await verified(file, asset)) { progress(100); return file }
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(900000) })
      check(response.ok && response.body && response.url.startsWith('https://'), 'Не удалось скачать обновление.')
      const handle = await fs.open(temp, 'wx', 0o600)
      let bytes = 0, percent = -1
      try {
        for await (const chunk of response.body) {
          bytes += chunk.length
          check(bytes <= asset.size, 'Размер файла не совпадает с релизом.')
          await handle.writeFile(chunk)
          const next = Math.min(99, Math.floor(100 * bytes / asset.size))
          if (next !== percent) progress(percent = next)
        }
      } finally { await handle.close() }
      check(bytes === asset.size && await verified(temp, asset),
        'Проверка файла не пройдена. Установщик не открыт.')
      await fs.rename(temp, file)
      progress(100)
      return file
    } catch (e) {
      if (e instanceof UserError) throw e
      throw new UserError('Не удалось скачать обновление. Проверьте сеть и свободное место.')
    } finally { await fs.unlink(temp).catch(() => {}) }
  }

  async clean() {
    // Limit cleanup to our versioned payloads. Keep a prepared future update
    // across restarts, including when GitHub is temporarily unavailable.
    if (!(await fs.lstat(this.cache).catch(() => null))?.isDirectory()) return
    const entries = await fs.readdir(this.cache, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const match = /^Pagrysha-Codex-(\d+\.\d+\.\d+)-(?:win-x64\.exe|mac-arm64\.dmg)$/.exec(entry.name)
      const file = path.join(this.cache, entry.name)
      if ((match && !newer('v' + match[1], this.app.getVersion())) ||
          (/^[0-9a-f-]{36}\.part$/.test(entry.name) && Date.now() - (await fs.stat(file)).mtimeMs > 86400000)) {
        await fs.unlink(file).catch(() => {})
      }
    }
  }

  async manual(file, asset) {
    const downloads = this.app.getPath('downloads')
    await fs.mkdir(downloads, { recursive: true })
    let dest = path.join(downloads, asset.name)
    if (!await verified(dest, asset)) {
      if (await fs.lstat(dest).catch(() => null)) dest = dest.replace(/(\.\w+)$/, '-' + Date.now() + '$1')
      await fs.copyFile(file, dest, fs.constants.COPYFILE_EXCL)
      check(await verified(dest, asset), 'Проверка файла в «Загрузках» не пройдена.')
    }
    check(!await this.shell.openPath(dest), 'Файл сохранён в «Загрузки». Откройте его вручную.')
    return path.basename(dest)
  }

  async install(tag, progress = () => {}, canQuit = () => true, manual = false) {
    const asset = this.asset
    check(asset && tag === asset.tag && !this.busy, 'Повторите проверку обновлений.')
    this.busy = true
    try {
      const file = await this.stage(asset, progress)
      if (!manual && asset.restart && await this.canRestart()) {
        check(canQuit(), 'Дождитесь завершения активных задач перед перезапуском.')
        try {
          if (this.platform === 'darwin') await this.mac.handoff(file, asset.tag.slice(1), canQuit)
          else await this.runInstaller(file)
        } catch { throw new UserError('Не удалось запустить обновление. Откройте установщик вручную.') }
        this.app.quit()
        return ''
      }
      return await this.manual(file, asset)
    } finally { this.busy = false }
  }
}
module.exports = { Updates, newer }
