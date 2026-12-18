const analytics = require('./analytics.cjs')
const gmail = require('./gmail.cjs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')
const toml = require('smol-toml')
const { parseTOML } = require('toml-eslint-parser')
const { check, UserError, readOptional, atomicWrite } = require('./storage.cjs')

const presets = {
  gmail: 'pagrysha_gmail',
  yandex: 'pagrysha_yandex', social: 'pagrysha_social',
  files: 'pagrysha_filesystem', calendar: 'pagrysha_calendar', web: 'pagrysha_web',
  ddg: 'pagrysha_ddg', you: 'pagrysha_you', postmypost: 'pagrysha_postmypost',
}
const posting = { url: 'https://mcp.postmypost.io/mcp', bearer_token_env_var: 'POSTMYPOST_TOKEN' }
const freeSearch = {
  ddg: { command: 'npx', args: ['-y', '@oevortex/ddg_search@latest'] },
  you: { url: 'https://api.you.com/mcp/free' },
}
const webCommands = {
  fetch: { command: 'uvx', args: ['mcp-server-fetch'] },
  tavily: { command: 'npx', args: ['-y', 'tavily-mcp@0.2.22'], env_vars: ['TAVILY_API_KEY'] },
  brave: { command: 'npx', args: ['-y', '@brave/brave-search-mcp-server@2.2.0', '--transport', 'stdio'], env_vars: ['BRAVE_API_KEY'] },
}
// Defaults are local to this invocation. Only a deliberate switch edit writes config.toml.
function searchArgs(servers, enabled, npmCache) {
  const configured = new Set(servers.map(server => server.name))
  if (!enabled) {
    return [presets.ddg, presets.you, presets.web].filter(name => configured.has(name))
      .flatMap(name => ['-c', `mcp_servers.${name}.enabled=false`])
  }
  const ddg = servers.find(s => s.name === presets.ddg)
  if (ddg && (ddg.kind !== 'ddg' || !ddg.enabled)) return []
  const fields = ddg ? {} : { ...freeSearch.ddg, startup_timeout_sec: 60, enabled: true }
  // Keep npx's transient dependency tree separate from other apps and terminals.
  if (npmCache) fields['env.NPM_CONFIG_CACHE'] = npmCache
  return Object.entries(fields).flatMap(([key, value]) => ['-c', `mcp_servers.${presets.ddg}.${key}=${JSON.stringify(value)}`])
}

const digest = value => createHash('sha256').update(value).digest('hex')
const validName = name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(name) && !(name in Object.prototype)
const localPath = value => typeof value === 'string' && path.isAbsolute(value) && !/[\0\r\n]/.test(value)
const validVar = name => /^[A-Z_][A-Z_0-9]{0,95}$/.test(name) &&
  !/^(?:CODEX|OPENAI|NODE|ELECTRON|NPM|DYLD|LD_|PYTHON|UV_|PAGRYSHA|POSTMYPOST|TAVILY_API_KEY|BRAVE_API_KEY|PATH$|HOME$|USERPROFILE$|SYSTEMROOT$|COMSPEC$|SHELL$|PATHEXT$)/i.test(name)

function parse(source) {
  try {
    const text = source.replace(/^\uFEFF/, '')
    const tables = parseTOML(text).body[0].body.filter(node => node.type === 'TOMLTable' && node.resolvedKey[0] === 'mcp_servers')
    return { text, bom: source.slice(0, source.length - text.length), tables, servers: toml.parse(text).mcp_servers || {} }
  } catch { throw new UserError('Не удалось разобрать config.toml. Проверьте синтаксис файла. Изменения не записаны.') }
}
const tablesFor = (doc, name) => doc.tables.filter(t => t.resolvedKey[1] === name)

function publicServer(doc, name) {
  const value = doc.servers[name]
  const base = { name, enabled: value.enabled !== false }
  const header = tablesFor(doc, name).find(t => t.resolvedKey.length === 2)
  const line = header && doc.text.slice(header.range[0]).split(/\r?\n/, 1)[0]
  const kind = line?.match(/# Pagrysha (files|calendar|gmail|web|ddg|you|postmypost|yandex|social|custom)\s*$/)?.[1]
  // Never send existing private commands, arguments or env values to the window.
  if (!kind || (kind !== 'custom' && presets[kind] !== name)) return { ...base, kind: 'external' }
  if (kind === 'postmypost') return value.url === posting.url && value.bearer_token_env_var === posting.bearer_token_env_var
    ? { ...base, kind } : { ...base, kind: 'external' }
  if (Object.hasOwn(analytics.fields, kind)) return { ...base, kind }
  if (Object.hasOwn(freeSearch, kind)) return { ...base, kind }
  if (kind === 'files') return { ...base, kind, folder: value.args?.at(-1) || '' }
  if (kind === 'gmail') return { ...base, kind, credentials: value.env?.GMAIL_OAUTH_PATH || '', tokens: value.env?.GMAIL_TOKEN_PATH || '' }
  if (kind === 'calendar') return {
    ...base, kind, credentials: value.env?.GOOGLE_OAUTH_CREDENTIALS || '',
    tokens: value.env?.GOOGLE_CALENDAR_MCP_TOKEN_PATH || '',
  }
  if (kind === 'web') return {
    ...base, kind, search: Object.keys(webCommands).find(key => value.args?.includes(webCommands[key].args.at(1) || webCommands[key].args[0])) || 'fetch',
  }
  return { ...base, kind, command: value.command, args: value.args || [], variables: value.env_vars || [] }
}

function serialize(server, env) {
  const { name, enabled, kind } = server
  check(validName(name), 'Имя сервера должно состоять из латинских букв, цифр, дефисов и подчёркиваний.')
  check(typeof enabled === 'boolean')
  check(kind === 'custom' ? !Object.values(presets).includes(name) : presets[kind] === name)
  let fields
  switch (kind) {
    case 'social':
    case 'yandex':
      fields = env
      break
    case 'files':
      check(localPath(server.folder), 'Выберите папку базы знаний.')
      fields = {
        command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem@2.4.3', server.folder],
        enabled_tools: ['list_allowed_directories', 'list_directory', 'list_directory_with_sizes', 'directory_tree',
          'get_file_info', 'search_files', 'read_text_file', 'read_media_file', 'read_multiple_files'],
      }
      break
    case 'gmail':
      check(localPath(server.credentials) && localPath(server.tokens), 'Укажите файл OAuth и путь к токену.')
      fields = gmail.server(server)
      break
    case 'calendar':
      check(localPath(server.credentials), 'Укажите путь к credentials.json.')
      check(!server.tokens || localPath(server.tokens), 'Укажите путь к файлу токенов.')
      fields = {
        command: 'npx', args: ['-y', '@cocal/google-calendar-mcp@2.8.1'],
        env: {
          GOOGLE_OAUTH_CREDENTIALS: server.credentials,
          ...(server.tokens ? { GOOGLE_CALENDAR_MCP_TOKEN_PATH: server.tokens } : {}),
        },
      }
      break
    case 'web':
      check(Object.hasOwn(webCommands, server.search))
      fields = webCommands[server.search]
      break
    case 'postmypost':
      fields = posting
      break
    case 'ddg':
    case 'you':
      fields = freeSearch[kind]
      break
    case 'custom':
      check(['npx', 'uvx'].includes(server.command), 'Поддерживаются npx и uvx.')
      check(Array.isArray(server.args) && server.args.length && server.args.length <= 64 &&
        server.args.every(arg => typeof arg === 'string' && arg.length && arg.length <= 2048 && !/[\0\r\n]/.test(arg)),
      'Введите один аргумент в каждой строке.')
      fields = { command: server.command, args: server.args, env_vars: Object.keys(env) }
      break
    default: throw new UserError('Неизвестный тип сервера.')
  }
  const block = toml.stringify({ mcp_servers: { [name]: { enabled, startup_timeout_sec: 60, ...fields } } }).trimEnd()
  return block.replace('\n', ' # Pagrysha ' + kind + '\n')
}

// Update individual values so comments and extra keys added in an external editor survive.
function mergeSettings(doc, name, kind, replacement, eol) {
  const field = row => row.key.keys.length === 1 && (row.key.keys[0].name || row.key.keys[0].value)
  const edits = []
  for (const proposed of tablesFor(parse(replacement), name)) {
    const table = tablesFor(doc, name).find(t => JSON.stringify(t.resolvedKey) === JSON.stringify(proposed.resolvedKey))
    check(table, 'Структура секции изменилась. Проверьте config.toml.')
    const pending = new Map(proposed.body.map(row => [field(row), row]))
    pending.delete('startup_timeout_sec')
    pending.delete('enabled_tools')
    const optional = kind === 'web' ? 'env_vars' : kind === 'calendar' ? 'GOOGLE_CALENDAR_MCP_TOKEN_PATH' : null
    for (const row of table.body) {
      const key = field(row)
      const next = pending.get(key)
      if (next) {
        edits.push([...row.value.range, replacement.slice(...next.value.range)])
        pending.delete(key)
      } else if (key && key === optional) edits.push([...row.range, ''])
    }
    if (pending.size) {
      const extra = [...pending.values()].map(row => replacement.slice(...row.range)).join(eol)
      const at = table.body[0]?.range[0] ?? table.range[1]
      edits.push([at, at, table.body.length ? extra + eol : eol + extra])
    }
  }
  return edits.sort((a, b) => b[0] - a[0]).reduce((text, [a, b, value]) => text.slice(0, a) + value + text.slice(b), doc.text)
}

// Change only the selected TOML ranges. Avoid reserializing other tools, profiles or comments.
function modify(doc, patch, env) {
  const name = patch.op === 'save' ? patch.server?.name : patch.name
  check(validName(name), 'Недопустимое имя сервера.')
  const current = Object.hasOwn(doc.servers, name) ? publicServer(doc, name) : null
  const eol = doc.text.includes('\r\n') ? '\r\n' : '\n'
  const tables = tablesFor(doc, name)
  const root = tables.find(t => t.resolvedKey.length === 2)
  let result = doc.text
  if (patch.op === 'toggle') {
    check(current && root && typeof patch.enabled === 'boolean', 'Для этого сервера измените enabled вручную в config.toml.')
    const enabled = root.body.find(row => row.key.keys.length === 1 && (row.key.keys[0].name || row.key.keys[0].value) === 'enabled')
    if (enabled) {
      const [a, b] = enabled.value.range
      result = result.slice(0, a) + String(patch.enabled) + result.slice(b)
    } else {
      const at = root.body[0]?.range[0] ?? root.range[1]
      const entry = 'enabled = ' + patch.enabled
      result = result.slice(0, at) + (root.body.length ? entry + eol : eol + entry) + result.slice(at)
    }
  } else {
    check(!current || current.kind !== 'external', 'Сервер с таким именем уже настроен за пределами приложения.')
    check(['save', 'remove'].includes(patch.op))
    if (patch.op === 'remove') check(current?.kind === 'custom')
    if (current && patch.op === 'save') check(patch.server.kind === current.kind)
    const replacement = patch.op === 'save' ? serialize(patch.server, env).replaceAll('\n', eol) : ''
    if (!current) {
      const gap = result && !result.endsWith('\n') ? eol + eol : result ? eol : ''
      result += gap + replacement + eol
    } else if (patch.op === 'save') {
      result = mergeSettings(doc, name, current.kind, replacement, eol)
    } else {
      check(root && tables.length === 1, 'Найдены дополнительные секции сервера. Проверьте config.toml.')
      result = result.slice(0, root.range[0]) + result.slice(root.range[1])
    }
  }
  const parsed = parse(result)
  check(patch.op === 'remove' ? !Object.hasOwn(parsed.servers, name) : Object.hasOwn(parsed.servers, name), 'Проверка TOML не пройдена.')
  return doc.bom + result
}

class Connectors {
  constructor(home, vault) {
    this.file = path.join(home, 'config.toml')
    this.vault = vault
  }
  async snapshot() {
    const raw = await readOptional(this.file)
    const doc = parse(raw?.toString('utf8') || '')
    const view = { path: this.file, revision: digest(raw || ''), servers: Object.keys(doc.servers).map(name => publicServer(doc, name)) }
    return { raw, doc, view }
  }
  async read() {
    const { view } = await this.snapshot()
    const mail = view.servers.find(s => s.kind === 'gmail')
    if (mail) mail.authorized = await gmail.inspect(mail).then(info => Boolean(info.raw), () => false)
    const managed = view.servers.filter(s => Object.hasOwn(analytics.fields, s.kind))
    if (managed.length) {
      const { data } = await this.vault.read()
      for (const s of managed) {
        s.saved = analytics.fields[s.kind].filter(k => data.analytics?.[k])
        s.identifiers = Object.fromEntries(s.saved.filter(k => !/TOKEN|KEY/.test(k)).map(k => [k, data.analytics[k]]))
      }
    }
    return view
  }
  async syncFolder(cwd) {
    const config = await this.read()
    const files = config.servers.find(s => s.kind === 'files')
    if (files && files.folder !== cwd) {
      await this.edit(config.revision, { op: 'save', server: { ...files, folder: cwd } })
    }
  }
  async edit(revision, patch) {
    const { raw, doc, view } = await this.snapshot()
    check(revision === view.revision, 'Настройки изменились в другом окне. Обновите список.')
    check(patch && ['save', 'toggle', 'remove'].includes(patch.op))
    const name = patch.op === 'save' ? patch.server?.name : patch.name
    check(validName(name), 'Введите уникальное имя латиницей.')
    const current = view.servers.find(s => s.name === name)
    if (patch.op === 'save' && patch.create) check(!current, 'Сервер с таким именем уже существует.')
    const target = patch.op === 'save' ? patch.server : current
    check(target)
    const enable = patch.op === 'toggle' ? patch.enabled : patch.op === 'save' && target.enabled
    if (target.kind === 'gmail' && (enable || patch.op === 'save')) {
      target.tokens ||= path.join(path.dirname(this.vault.file), 'gmail-token.json')
      check(localPath(target.credentials) && localPath(target.tokens) && /\.json$/i.test(target.tokens), 'Укажите путь к credentials.json и отдельный JSON-файл токена.')
      await gmail.inspect(target)
    }
    if (enable && target.kind === 'files') check(localPath(target.folder) && (await fs.stat(target.folder).catch(() => null))?.isDirectory(), 'Папка не найдена.')
    if (enable && target.kind === 'calendar') check(localPath(target.credentials) && (await fs.stat(target.credentials).catch(() => null))?.isFile(), 'Файл credentials.json не найден.')
    if (enable && target.kind === 'web' && target.search !== 'fetch') {
      check((await this.vault.flags())[target.search], 'Сначала добавьте соответствующий ключ в разделе API.')
    }
    let vaultEntry
    let env = {}
    if (Object.hasOwn(analytics.fields, target.kind)) {
      vaultEntry = await this.vault.read()
      analytics.edit(vaultEntry, target.kind, patch.analytics, enable)
      env = analytics.server(target.kind, this.vault)
    }
    if (target.kind === 'postmypost') {
      if (patch.op === 'save' && patch.apiKey !== undefined) {
        check(typeof patch.apiKey === 'string' && patch.apiKey.trim() && patch.apiKey.length < 8192 &&
          !/[\0\r\n]/.test(patch.apiKey), 'Проверьте ключ Postmypost.')
        vaultEntry = await this.vault.read()
        vaultEntry.data.api.postmypost = patch.apiKey.trim()
      } else if (enable) check((await this.vault.flags()).postmypost, 'Добавьте ключ Postmypost.')
    }
    if (target.kind === 'custom' && patch.op !== 'toggle') {
      vaultEntry = await this.vault.read()
      env = { ...(current ? vaultEntry.data.env[name] : {}) }
      const changes = Object.entries(patch.env || {})
      check(changes.length <= 64)
      for (const [key, value] of changes) {
        check(validVar(key), 'Для ENV используйте заглавные латинские буквы и цифры. Системные имена зарезервированы.')
        if (value === null) delete env[key]
        else {
          check(typeof value === 'string' && value.length && value.length < 8192 && !value.includes('\0'), 'Проверьте значение ENV.')
          check(!Object.entries(vaultEntry.data.env).some(([other, vars]) => other !== name && key in vars),
            'Одно имя ENV нельзя использовать для разных секретов.')
          env[key] = value
        }
      }
      if (patch.op === 'remove') delete vaultEntry.data.env[name]
      else vaultEntry.data.env[name] = env
    }
    const updated = modify(doc, patch, env)
    const encrypted = vaultEntry && await this.vault.write(vaultEntry)
    try { await atomicWrite(this.file, updated, raw) }
    catch (error) {
      if (vaultEntry && encrypted) {
        if (vaultEntry.raw) await atomicWrite(this.vault.file, vaultEntry.raw, encrypted)
        else await fs.unlink(this.vault.file)
      }
      throw error
    }
    return this.read()
  }
  async environment(mode, liveSearch = true) {
    const { servers } = await this.read()
    const result = {}
    const relevant = servers.filter(s => s.enabled && (s.kind === 'custom' || s.kind === 'postmypost' || (liveSearch && s.kind === 'web' && s.search !== 'fetch')))
    if (mode !== 'api' && !relevant.length) return result
    const { data } = await this.vault.read()
    if (mode === 'api') {
      check(data.api.openai, 'Добавьте ключ OpenAI в настройках API.')
      result.CODEX_API_KEY = data.api.openai
    }
    for (const server of relevant) {
      if (server.kind === 'postmypost') {
        check(data.api.postmypost, 'Добавьте ключ Postmypost или отключите коннектор.')
        result[posting.bearer_token_env_var] = data.api.postmypost
      } else if (server.kind === 'web') {
        check(data.api[server.search], 'Для включённого поиска нужен ключ API.')
        result[webCommands[server.search].env_vars[0]] = data.api[server.search]
      } else {
        for (const variable of server.variables) {
          check(validVar(variable) && data.env[server.name]?.[variable], 'Заполните ENV для своего MCP-сервера.')
          result[variable] = data.env[server.name][variable]
        }
      }
    }
    return result
  }
}

module.exports = { Connectors, modify, parse, searchArgs }
