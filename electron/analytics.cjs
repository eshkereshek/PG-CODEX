const { execFile } = require('node:child_process')
const path = require('node:path')
const { existsSync } = require('node:fs')
const { mkdir, lstat, writeFile } = require('node:fs/promises')
const { readOptional, atomicWrite, check, UserError } = require('./storage.cjs')

const fields = {
  yandex: ['YANDEX_DIRECT_TOKEN', 'YANDEX_CLIENT_LOGIN'],
  social: ['VK_TOKEN', 'VK_GROUP_ID', 'TG_BOT_TOKEN', 'TG_CHANNEL_ID', 'IG_USERNAME', 'YT_CHANNEL_ID', 'YT_API_KEY'],
}
const packaged = path.basename(path.dirname(__dirname)) === 'app.asar'
const script = path.join(packaged ? process.resourcesPath : path.dirname(__dirname), 'scripts', 'fetch_analytics.py')
const python = process.platform === 'win32' ? 'python.exe' : 'python3'
function interpreter() {
  const dirs = [...(process.env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
  return dirs.filter(p => path.isAbsolute(p)).map(dir => path.join(dir, python)).find(existsSync) || python
}
async function install(cwd) {
  const dir = path.join(cwd, 'scripts')
  await mkdir(dir, { recursive: true })
  check((await lstat(dir)).isDirectory(), 'Проверьте папку scripts.')
  await writeFile(path.join(dir, 'fetch_analytics.py'), await readOptional(script), { flag: 'wx' })
    .catch(e => { if (e.code !== 'EEXIST') throw e })
}
const snapshot = vault => path.join(path.dirname(vault.file), 'analytics_latest.json')
function server(kind, vault) {
  return { command: interpreter(), args: ['-I', '-X', 'utf8', script, '--mcp', kind, snapshot(vault)] }
}
function edit(entry, kind, patch, enabled) {
  const data = entry.data.analytics ??= {}
  for (const [k, v] of Object.entries(patch || {})) {
    check(fields[kind].includes(k))
    if (v === null) delete data[k]
    else {
      check(typeof v === 'string' && v.trim() && v.length <= 2048 && !/[\r\n\0]/.test(v), 'Проверьте значение ' + k)
      data[k] = v.trim()
    }
  }
  if (enabled && kind === 'yandex') check(data.YANDEX_DIRECT_TOKEN, 'Укажите OAuth-токен Яндекс.Директа.')
}
function needsReport(request) {
  return request.briefing || /аналитик|статистик|метрик|охват|просмотр|реклам|директ|заявк|конверси|подписчик|трафик|лиды|показател|отч[её]т|сводк|расход.*(вк|vk)|показы|клики|стата|analytics|ctr\b|cpc\b/i.test(request.text)
}

async function collect(settings, vault, run = {}) {
  const active = kind => settings.servers.some(s => s.kind === kind && s.enabled)
  const targets = [...(active('yandex') ? ['yandex'] : []), ...(active('social') ? ['vk', 'telegram', 'instagram', 'youtube'] : [])]
  const hints = ['Если сведений нет, подскажи точные поля в Настройки → Коннекторы MCP.']
  if (active('postmypost')) hints.push('Проверь подключённый Postmypost MCP, прочитай недостающие показатели соцсетей.')
  if (!active('yandex')) hints.push('Для Яндекс.Директа включите карточку и заполните YANDEX_DIRECT_TOKEN.')
  if (!active('social') && !active('postmypost')) hints.push('Включите «Соцсети», укажите VK_TOKEN + VK_GROUP_ID, TG_BOT_TOKEN + TG_CHANNEL_ID, IG_USERNAME или YT_CHANNEL_ID по нужным сетям.')
  if (!targets.length) return { hints }
  const { data } = await vault.read()
  const env = {}
  for (const kind of Object.keys(fields)) if (active(kind)) {
    for (const k of fields[kind]) if (data.analytics?.[k]) env[k] = data.analytics[k]
  }
  check(!run.cancelled, 'Запрос остановлен.')
  // Only run our bundled copy. Never execute a workspace file with access to tokens.
  const result = await new Promise((resolve, reject) => {
    const child = run.child = execFile(interpreter(), ['-I', '-X', 'utf8', script, '--stdin'], {
      cwd: settings.cwd, windowsHide: true, timeout: 38000, maxBuffer: 128000,
    }, (error, stdout) => {
      run.child = undefined
      if (error) return reject(new UserError('Не удалось собрать аналитику. Проверьте Python 3.9+, сеть и доступ к рабочей папке.'))
      try { resolve(JSON.parse(stdout)) } catch { reject(new UserError('Ошибка чтения отчёта аналитики.')) }
    })
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ env, targets }))
  })
  const file = snapshot(vault)
  await atomicWrite(file, JSON.stringify(result), await readOptional(file))
  return { ...result, hints }
}
module.exports = { fields, edit, server, install, collect, needsReport }
