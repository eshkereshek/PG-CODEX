import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import { ChartNoAxesCombined, Users, CalendarDays, Cable, ChevronRight, FileSearch, FolderOpen, Globe2, KeyRound, Plus, RefreshCw, Search, Send, Trash2, X } from 'lucide-react'
import type { ConfigView, KeyState, Server, ServerEdit } from '../bridge'
import { Button, Confirm, IconButton, Modal } from './UI'

const analyticsFields = {
  yandex: [['YANDEX_DIRECT_TOKEN', 'OAuth-токен'], ['YANDEX_CLIENT_LOGIN', 'Логин клиента агентства, если нужен']],
  social: [
    ['VK_TOKEN', 'Токен сообщества ВК'], ['VK_GROUP_ID', 'ID сообщества ВК'],
    ['TG_BOT_TOKEN', 'Токен Telegram-бота'], ['TG_CHANNEL_ID', 'ID канала или @имя'],
    ['IG_USERNAME', 'Публичный ник Instagram'], ['YT_CHANNEL_ID', 'ID канала YouTube (UC…)'],
    ['YT_API_KEY', 'Ключ YouTube Data API, если есть'],
  ],
}

const presets: Server[] = [
  { name: 'pagrysha_yandex', kind: 'yandex', enabled: false },
  { name: 'pagrysha_social', kind: 'social', enabled: false },
  { name: 'pagrysha_filesystem', kind: 'files', enabled: false },
  { name: 'pagrysha_postmypost', kind: 'postmypost', enabled: false },
  { name: 'pagrysha_calendar', kind: 'calendar', enabled: false },
  { name: 'pagrysha_gmail', kind: 'gmail', enabled: false },
  { name: 'pagrysha_ddg', kind: 'ddg', enabled: true },
  { name: 'pagrysha_you', kind: 'you', enabled: false },
  { name: 'pagrysha_web', kind: 'web', enabled: false, search: 'fetch' },
]
const info = {
  yandex: { title: 'Яндекс.Директ', hint: 'Расход, показы, клики и конверсии за вчера', Icon: ChartNoAxesCombined },
  social: { title: 'Соцсети', hint: 'ВК, Telegram, Instagram и YouTube · бесплатная аналитика', Icon: Users },
  files: { title: 'Filesystem', hint: 'Рабочая папка агентов · только чтение', Icon: FolderOpen },
  postmypost: { title: 'Postmypost MCP', hint: 'Автопостинг и аналитика · нужен API Key', Icon: Send },
  calendar: { title: 'Google Calendar', hint: 'Расписание и события · требуется credentials.json', Icon: CalendarDays },
  gmail: { title: 'Gmail API', hint: 'Важные письма и счета · только чтение', Icon: Mail },
  ddg: { title: 'DuckDuckGo Search MCP', hint: 'Без ключа · при первом запуске npx загрузит пакет', Icon: Search },
  you: { title: 'You.com Free Search MCP', hint: 'Поиск и чтение страниц · до 100 запросов в сутки без ключа', Icon: FileSearch },
  web: { title: 'Web Search / Fetch', hint: 'Поиск и чтение страниц для Ивана', Icon: Globe2 },
  custom: { title: '', hint: 'Свой MCP-сервер', Icon: Cable },
  external: { title: '', hint: 'Из конфигурации Codex', Icon: Cable },
}
const providers = { fetch: 'Fetch · uvx', tavily: 'Tavily Search', brave: 'Brave Search' } as const
const api = () => window.desktop!.connectors

function Toggle({ name, value, disabled, toggle }: { name: string; value: boolean; disabled?: boolean; toggle: () => void }) {
  return <button type="button" className="settings-switch" role="switch" aria-label={name}
    aria-checked={value} disabled={disabled} onClick={toggle}><span/></button>
}

function ServerEditor({ initial, existing, save, close, keys, onKeys, calendar }: {
  calendar?: string
  initial: Server; existing: boolean; save: (patch: ServerEdit) => Promise<void>
  close: () => void; keys?: KeyState; onKeys: () => void
}) {
  const [form, set] = useState(initial)
  const [analytics, setAnalytics] = useState<Record<string, string | null>>({})
  const [args, updateArgs] = useState(initial.args?.join('\n') || '')
  const [apiKey, setApiKey] = useState('')
  const [values, updateValues] = useState((initial.variables || []).map(key => ({ key, value: '', saved: true })))
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const { kind, search = 'fetch' } = form
  const change = (patch: Partial<Server>) => set(prev => ({ ...prev, ...patch }))
  const missing = kind === 'postmypost' ? !keys?.postmypost && !apiKey.trim() :
    kind === 'web' && search !== 'fetch' && !keys?.[search]
  const title = info[kind].title || (existing ? 'Настроить MCP-сервер' : 'Добавить свой MCP-сервер')
  async function submit(remove = false) {
    setError('')
    setWaiting(true)
    try {
      if (remove) await save({ op: 'remove', name: initial.name })
      else if (kind === 'social' || kind === 'yandex') {
        await save({ op: 'save', server: form, create: !existing, analytics })
      } else if (kind === 'postmypost') {
        await save({ op: 'save', server: form, create: !existing, ...(apiKey.trim() && { apiKey: apiKey.trim() }) })
      } else {
        const env: Record<string, string | null> = {}
        const names = new Set<string>()
        for (const { key, value, saved } of values) {
          const name = key.trim()
          if (!name || (!saved && !value)) throw new Error('Заполните имя и значение ENV или удалите пустую строку.')
          if (names.has(name)) throw new Error('Имена ENV должны быть уникальными.')
          names.add(name)
          if (value) env[name] = value
        }
        for (const old of initial.variables || []) if (!names.has(old)) env[old] = null
        const server = { ...form, name: form.name.trim(), args: args.split('\n').map(s => s.trim()).filter(Boolean) }
        await save({ op: 'save', server, env, create: !existing })
      }
      close()
    } catch (e) { setError((e as Error).message) }
    finally { setWaiting(false); setConfirm(false) }
  }
  function pathField(field: 'credentials' | 'tokens', text: string) {
    return <label>{text}
      <span className="file-entry">
        <input aria-label={text} value={form[field] || ''} placeholder={field === 'tokens' ? 'Необязательно' : 'Путь к credentials.json'}
          onChange={e => change({ [field]: e.target.value })}/>
        <IconButton title={`Выбрать файл · ${text}`} onClick={async () => {
          try {
            const value = await api().choose(kind === 'gmail' && field === 'tokens' ? 'token' : 'file')
            if (value) change({ [field]: value })
          } catch (e) { setError((e as Error).message) }
        }}><FolderOpen size={18}/></IconButton>
      </span>
    </label>
  }
  return <Modal title={title} onClose={close}>
    <form className="connector-editor" onSubmit={e => { e.preventDefault(); void submit() }}>
      {(kind === 'social' || kind === 'yandex') && <>
        <p className="hint">{kind === 'social'
          ? 'Заполните только нужные сети. Для ВК и Telegram нужны токен и ID. Данные Instagram зависят от публичного доступа. Для YouTube без ключа доступна только лента видео.'
          : 'Используйте OAuth-токен с доступом к отчётам Директа. Логин клиента нужен для агентского кабинета.'}</p>
        {analyticsFields[kind].map(([key, title]) => {
          const secret = /TOKEN|KEY/.test(key)
          const saved = initial.saved?.includes(key)
          const value = analytics[key] === null ? '' : analytics[key] ?? initial.identifiers?.[key] ?? ''
          return <label key={key}>{title}
            <span className="file-entry">
              <input aria-label={key} type={secret ? 'password' : 'text'} autoComplete="off" maxLength={2048}
                placeholder={analytics[key] === null ? 'Будет удалено' : saved ? 'Сохранено · введите для замены' : key}
                value={value} onChange={e => setAnalytics({ ...analytics, [key]: e.target.value || null })}/>
              {saved && <IconButton title={'Удалить ' + key} onClick={() => setAnalytics({ ...analytics, [key]: null })}><X size={15}/></IconButton>}
            </span>
          </label>
        })}
        <p className="hint">Токены шифруются на этом устройстве. Статистика обновляется перед брифингом и по запросу. Для сбора нужен Python 3.9 или новее.</p>
      </>}
      {kind === 'postmypost' && <>
        <label>Postmypost API Key
          <input type="password" aria-label="Postmypost API Key" autoComplete="new-password" maxLength={8192}
            autoFocus disabled={waiting} value={apiKey} onChange={e => setApiKey(e.target.value)}
            placeholder={keys?.postmypost ? 'Ключ сохранён. Введите новый для замены' : 'Вставьте токен API из Postmypost'}/>
        </label>
        <p className="hint">Для автопостинга подключите соцсети в проекте Postmypost. Согласуйте с агентом текст, аккаунты, дату и время публикации.</p>
        <p className="hint">Приложение хранит ключ в зашифрованном виде на этом устройстве. Удалить его можно в разделе «API-ключи».</p>
      </>}
      {kind === 'gmail' && <>
        <p className="hint">Включите Gmail API в том же проекте Google Cloud, что и Календарь.</p>
        {pathField('credentials', 'OAuth Desktop · credentials.json')}
        <Button className="secondary compact-btn" disabled={!calendar}
          onClick={() => change({ credentials: calendar })}>Взять ключ от Google Calendar</Button>
        {pathField('tokens', 'Отдельный файл токена Gmail')}
        <p className="hint">Оставьте поле пустым, чтобы хранить токен в профиле приложения. После сохранения нажмите «Войти в Gmail» в списке коннекторов. Черновики остаются в чате.</p>
      </>}
      {kind === 'calendar' && <>
        {pathField('credentials', 'Файл OAuth · credentials.json')}
        {pathField('tokens', 'Файл токенов · tokens.json')}
        <p className="hint">Укажите пути к файлам. При первом запуске сервера может потребоваться отдельное согласие в Google.</p>
      </>}
      {kind === 'web' && <>
        <label>Сервис поиска</label>
        <div className="mode-selector search-providers">{(Object.keys(providers) as (keyof typeof providers)[]).map(key =>
          <Button key={key} aria-pressed={search === key} onClick={() => change({ search: key })}>{providers[key]}</Button>)}</div>
        <p className="hint">{search === 'fetch' ? 'Читает страницы по ссылке. Для поиска по запросу выберите Tavily или Brave.' :
          missing ? 'Для включения сервера сначала сохраните ключ.' : 'Сохранённый ключ будет передан сервису при запуске Codex.'}</p>
        {missing && <Button className="secondary compact-btn" onClick={onKeys}><KeyRound size={15}/>Перейти к API-ключам</Button>}
      </>}
      {kind === 'custom' && <>
        <label>Имя сервера
          <input required disabled={existing} placeholder="my-server" value={form.name} maxLength={63} onChange={e => change({ name: e.target.value })}/>
        </label>
        <div className="flex items-center justify-between">
          <span className="text-sm">Команда</span>
          <div className="mode-selector command-pick">{(['npx', 'uvx'] as const).map(command =>
            <Button key={command} aria-pressed={command === form.command} onClick={() => change({ command })}>{command}</Button>)}</div>
        </div>
        <label>Аргументы · по одному в строке
          <textarea value={args} onChange={e => updateArgs(e.target.value)} required rows={3}
            placeholder={form.command === 'npx' ? '-y\nимя-пакета' : 'имя-пакета'}/>
        </label>
        <div className="flex items-center justify-between">
          <span className="text-sm">Переменные окружения · ENV</span>
          <Button className="text-gold text-xs flex items-center gap-1" onClick={() => updateValues([...values, { key: '', value: '', saved: false }])}><Plus size={14}/>Добавить ENV</Button>
        </div>
        {values.map((row, i) => <div key={i} className="env-line">
          <input value={row.key} disabled={row.saved} aria-label="Имя ENV" placeholder="MY_TOKEN"
            onChange={e => updateValues(values.map((v, j) => i === j ? { ...v, key: e.target.value } : v))}/>
          <input type="password" autoComplete="new-password" value={row.value} aria-label="Значение ENV" placeholder={row.saved ? 'Сохранено' : 'Значение'}
            onChange={e => updateValues(values.map((v, j) => i === j ? { ...v, value: e.target.value } : v))}/>
          <IconButton title="Убрать переменную" onClick={() => updateValues(values.filter((_, j) => i !== j))}><X size={15}/></IconButton>
        </div>)}
        <p className="hint">Включайте только проверенные пакеты. Аргументы открыто записываются в TOML. Для секретов используйте ENV.</p>
      </>}
      <div className="connector-enable"><span>Включить сервер</span><Toggle name="Включить сервер" value={form.enabled} toggle={() => change({ enabled: !form.enabled })}/></div>
      {error && <p role="alert" className="settings-error">{error}</p>}
      <footer className="form-footer">
        {existing && kind === 'custom' && <Button className="delete-agent" onClick={() => setConfirm(true)}><Trash2 size={16}/>Удалить</Button>}
        <Button className="secondary" onClick={close}>Отмена</Button>
        <Button type="submit" className="primary" disabled={waiting || (form.enabled && missing)}>Сохранить</Button>
      </footer>
    </form>
    {confirm && <Confirm title="Удалить MCP-сервер?" text="Секция сервера и сохранённые для неё переменные будут удалены." label="Удалить"
      onClose={() => setConfirm(false)} onConfirm={() => void submit(true)}/>}
  </Modal>
}

export function McpPanel({ keys, onKeys, refreshKeys }: {
  keys?: KeyState; onKeys: () => void; refreshKeys: () => Promise<void>
}) {
  const [summary, setSummary] = useState('')
  async function collect() {
    setBusy(true)
    setSummary('')
    setError('')
    try {
      const data = await api().collect()
      setSummary(data.sources ? 'Обновлён analytics_latest.json\n' + Object.entries(data.sources).map(([name, row]) =>
        name + ' · ' + (row.status || (Array.isArray(row.missing) ? 'заполните ' + row.missing.join(', ') : 'получены данные'))
      ).join('\n') : 'Включите Яндекс.Директ или Соцсети. Данные Postmypost доступны в чате.')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  const [config, setConfig] = useState<ConfigView>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editor, edit] = useState<Server>()
  const [signingIn, setSigningIn] = useState(false)
  async function gmailLogin() {
    setSigningIn(true)
    setError('')
    try { setConfig(await api().gmailLogin()) }
    catch (e) { setError((e as Error).message) }
    finally { setSigningIn(false) }
  }
  function refresh() {
    setError('')
    setBusy(true)
    void api().read().then(setConfig).catch(e => setError(e.message)).finally(() => setBusy(false))
  }
  useEffect(refresh, [])
  async function save(patch: ServerEdit) {
    if (!config) return
    setBusy(true)
    setError('')
    try {
      setConfig(await api().edit(config.revision, patch))
      if (patch.op === 'save' && patch.server.kind === 'postmypost') await refreshKeys()
    } finally { setBusy(false) }
  }
  const lookup = (name: string) => config?.servers.find(s => s.name === name)
  const rows = [...presets.map(preset => lookup(preset.name) || preset),
    ...config?.servers.filter(server => !presets.some(p => p.name === server.name)) || []]
  function toggle(server: Server) {
    if ((server.kind === 'yandex' || server.kind === 'social') && !server.enabled && !server.saved?.length) return edit({ ...server, enabled: true })
    if (server.kind === 'postmypost' && !server.enabled && !keys?.postmypost) return edit({ ...server, enabled: true })
    let patch: ServerEdit = { op: 'toggle', name: server.name, enabled: !server.enabled }
    if (!lookup(server.name)) {
      if (server.kind === 'calendar' || server.kind === 'gmail') return edit({ ...server, enabled: true })
      patch = { op: 'save', server: { ...server, enabled: !server.enabled }, create: true }
    }
    void save(patch).catch(e => setError(e.message))
  }
  return <section className="settings-stack">
    <div className="settings-info"><span className="min-w-0 flex-1">
      <strong className="block font-medium text-[color:var(--secondary)]">Общая конфигурация Codex CLI</strong>
      <span className="truncate block" title={config?.path}>{config?.path || '~/.codex/config.toml'}</span>
    </span><IconButton title="Обновить список" disabled={busy} onClick={refresh}><RefreshCw className={busy ? 'animate-spin' : ''} size={16}/></IconButton></div>
    {error && <p role="alert" className="settings-error">{error}</p>}
    <div className="flex items-center justify-between gap-2">
      <h3>Автосбор аналитики</h3>
      <Button className="secondary compact-btn" disabled={!config || busy} onClick={() => void collect()}>Собрать сейчас</Button>
    </div>
    {summary && <p role="status" className="hint whitespace-pre-wrap break-words">{summary}</p>}
    {rows.map(server => {
      const { Icon, title, hint } = info[server.kind]
      const name = title || server.name
      const extra = server.kind === 'gmail' && server.enabled ? (server.authorized ? 'Вход выполнен · только чтение' : 'Требуется вход') :
        server.kind === 'postmypost' && keys?.postmypost ? 'Автопостинг и аналитика · ключ сохранён' :
        server.credentials || (server.kind === 'web' && lookup(server.name) && providers[server.search || 'fetch']) || hint
      const editable = !['external', 'files', 'ddg', 'you'].includes(server.kind)
      return <div key={server.name} className="connector-card connector-row">
        <div className="provider-mark"><Icon size={18}/></div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate">{name}</h3>
          <p className="truncate" title={extra}>{extra}</p>
          {server.kind === 'gmail' && server.enabled && <Button className="secondary compact-btn mt-2"
            disabled={busy || signingIn} onClick={() => void gmailLogin()}>
            {signingIn ? 'Ожидаем Google…' : server.authorized ? 'Войти повторно' : 'Войти в Gmail'}
          </Button>}
          {server.kind === 'files' && config && <p className="truncate select-text" title={config.cwd}>{config.cwd}</p>}
        </div>
        {editable && <IconButton title={`Настроить ${name}`} disabled={busy || !config} onClick={() => edit(server)}><ChevronRight size={17}/></IconButton>}
        <Toggle name={name} value={server.enabled} disabled={busy || !config} toggle={() => toggle(server)}/>
      </div>
    })}
    <Button className="new-server" disabled={!config || busy}
      onClick={() => edit({ name: '', kind: 'custom', enabled: true, command: 'npx' })}><Plus size={16}/>Добавить свой MCP-сервер</Button>
    <p className="hint">DuckDuckGo по умолчанию включён для Pagrysha. Переключатели сразу меняют общий config.toml. При отключённом живом поиске поисковые серверы Pagrysha приостанавливаются до его включения.</p>
    {editor && <ServerEditor initial={editor} calendar={lookup('pagrysha_calendar')?.credentials}
      existing={!!lookup(editor.name)} save={save} close={() => edit(undefined)} keys={keys} onKeys={onKeys}/>}
  </section>
}
