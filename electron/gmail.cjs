const path = require('node:path')
const { createServer } = require('node:http')
const { randomBytes, createHash } = require('node:crypto')
const { existsSync } = require('node:fs')
const { check, UserError, readOptional, atomicWrite } = require('./storage.cjs')

const packaged = path.basename(path.dirname(__dirname)) === 'app.asar'
const script = path.join(packaged ? process.resourcesPath : path.dirname(__dirname), 'scripts', 'gmail.cjs')
const { scope, credentials, exchange, get } = require(script)

function server({ credentials, tokens }) {
  const name = process.platform === 'win32' ? 'node.exe' : 'node'
  const dirs = [...(process.env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin']
  const command = dirs.filter(path.isAbsolute).map(dir => path.join(dir, name)).find(existsSync) || name
  return { command, args: [script], enabled_tools: ['gmail_search', 'gmail_read'],
    env: { GMAIL_OAUTH_PATH: credentials, GMAIL_TOKEN_PATH: tokens } }
}

async function inspect(config) {
  const client = await credentials(config.credentials).catch(() => {
    throw new UserError('Выберите credentials.json для приложения Google OAuth типа Desktop.')
  })
  const raw = await readOptional(config.tokens)
  let token
  try { if (raw) token = JSON.parse(raw) } catch { /* refuse to overwrite unrelated files */ }
  check(!raw || (token?.scope === scope && token?.client_id === client.client_id && token?.refresh_token),
    'Для Gmail нужен отдельный файл токена. Укажите новый путь или оставьте поле пустым.')
  return { client, raw }
}

// Loopback redirect with an ephemeral port. Neither the OAuth code nor the tokens enter the renderer.
async function authorize(client, open) {
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  const listener = createServer()
  let timer
  try {
    await new Promise((resolve, reject) => {
      listener.once('error', reject)
      listener.listen(0, '127.0.0.1', resolve)
    })
    const redirect_uri = 'http://127.0.0.1:' + listener.address().port + '/'
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.search = new URLSearchParams({ client_id: client.client_id, redirect_uri, response_type: 'code',
      scope, state, access_type: 'offline', prompt: 'consent', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url') })
    const code = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new UserError('Время входа в Gmail истекло. Попробуйте ещё раз.')), 180000)
      listener.on('request', (req, res) => {
        let callback
        try { callback = new URL(req.url, redirect_uri) } catch { /* invalid request */ }
        if (req.method !== 'GET' || callback?.origin + callback?.pathname !== redirect_uri || callback.searchParams.get('state') !== state) {
          res.writeHead(400).end()
          return
        }
        const code = callback.searchParams.get('code')
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('Вернитесь в Pagrysha Codex. Эту вкладку можно закрыть.')
        if (code) resolve(code)
        else reject(new UserError('Вход в Gmail отменён.'))
      })
      open(url.href).catch(reject)
    })
    const token = await exchange(client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri })
    check(token.refresh_token, 'Google не вернул токен. Повторите вход с подтверждением доступа.')
    await get(token.access_token, 'profile')
    return { client_id: client.client_id, scope, refresh_token: token.refresh_token }
  } finally {
    clearTimeout(timer)
    listener.close()
    listener.closeAllConnections()
  }
}

let pending = false
async function login(config, open) {
  check(config?.enabled && !pending, 'Включите Gmail или дождитесь завершения входа.')
  pending = true
  try {
    const { client, raw } = await inspect(config)
    const token = await authorize(client, open)
    await atomicWrite(config.tokens, JSON.stringify(token), raw)
  } catch (error) {
    if (error instanceof UserError) throw error
    throw new UserError('Не удалось подключить Gmail. Проверьте сеть, доступ OAuth и включение Gmail API в проекте Google Cloud.')
  } finally { pending = false }
}
module.exports = { server, inspect, login }
