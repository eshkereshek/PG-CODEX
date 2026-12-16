const path = require('node:path')
const fs = require('node:fs/promises')
const { createHash } = require('node:crypto')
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

class Updates {
  constructor(app, shell, platform = process.platform) {
    this.app = app
    this.shell = shell
    this.platform = platform
  }
  async check() {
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
      const item = assets.find(a => a.name === name && a.browser_download_url === url && a.state === 'uploaded')
      if (item && ['win32','darwin'].includes(this.platform) && /^sha256:[0-9a-f]{64}$/.test(item.digest)
        && item.size > 0 && item.size < 1024 ** 3) {
        this.asset = { tag, name, url, digest: item.digest, size: item.size }
      }
    }
    return { current, tag, available, ready: Boolean(this.asset), notes: body?.slice(0, 8000) || '' }
  }

  async install(tag) {
    const asset = this.asset
    check(asset && tag === asset.tag && !this.busy, 'Повторите проверку обновлений.')
    this.busy = true
    let temp
    try {
      const downloads = this.app.getPath('downloads')
      await fs.mkdir(downloads, { recursive: true })
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(900000) })
      check(response.ok && response.body && response.url.startsWith('https://'), 'Не удалось скачать обновление.')
      temp = await fs.mkdtemp(path.join(downloads, '.pagrysha-'))
      const part = path.join(temp, 'download')
      const handle = await fs.open(part, 'wx', 0o600)
      const hash = createHash('sha256')
      let bytes = 0
      try {
        for await (const chunk of response.body) {
          bytes += chunk.length
          check(bytes <= asset.size, 'Размер файла не совпадает с релизом.')
          hash.update(chunk)
          await handle.writeFile(chunk)
        }
      } finally { await handle.close() }
      check(bytes === asset.size && 'sha256:' + hash.digest('hex') === asset.digest,
        'Проверка файла не пройдена. Установщик не открыт.')
      const file = path.join(downloads, asset.name)
      let dest = file
      // Never replace a file in Downloads. Publish only verified bytes.
      try { await fs.link(part, file) }
      catch (e) {
        if (e.code !== 'EEXIST') throw e
        dest = file.replace(/(\.\w+)$/, '-' + Date.now() + '$1')
        await fs.link(part, dest)
      }
      check(!await this.shell.openPath(dest), 'Файл сохранён в «Загрузки». Откройте его вручную.')
      return path.basename(dest)
    } catch (e) {
      if (e instanceof UserError) throw e
      throw new UserError('Не удалось сохранить обновление. Проверьте сеть и место в «Загрузках».')
    } finally {
      this.busy = false
      if (temp) {
        await fs.unlink(path.join(temp, 'download')).catch(() => {})
        await fs.rmdir(temp).catch(() => {})
      }
    }
  }
}
module.exports = { Updates, newer }
