import { UpdatePanel, type UpdateState } from './Updates'
import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, CircleCheck, Cpu, KeyRound, LoaderCircle, LockKeyhole, LogIn, Plug, RefreshCw, RotateCcw, SlidersHorizontal, Terminal, Trash2, WandSparkles } from 'lucide-react'
import { Button, Confirm, IconButton, Modal } from './UI'
import { McpPanel } from './McpPanel'
import { AgentSettings } from './AgentSettings'
import { SkillsPanel } from './SkillsPanel'
import { ArrowLeft, Search, Sun, X } from 'lucide-react'
import { AppearancePanel } from './AppearancePanel'
import { WindowControls } from './Header'
import type { Store } from '../services/workspace'
import type { CliStatus, KeyName, KeyState, Mode } from '../bridge'

const tabs = [
  { id: 'engine', label: 'Движок', Icon: Cpu, terms: 'codex cli обновления версия режим работы демо chatgpt вход сброс подключение' },
  { id: 'appearance', label: 'Внешний вид', Icon: Sun, terms: 'оформление тема фон шрифт цвета акцент светлый тёмный' },
  { id: 'agents', label: 'Агенты', Icon: SlidersHorizontal, terms: 'модель скорость папка живой поиск интернет gpt astra sol рассуждения' },
  { id: 'skills', label: 'Навыки', Icon: WandSparkles, terms: 'плагины skills живой текст фильтр' },
  { id: 'mcp', label: 'Коннекторы MCP', Icon: Plug, terms: 'аналитика яндекс директ соцсети вк telegram instagram youtube сервер поиск duckduckgo you.com postmypost calendar календарь filesystem' },
  { id: 'keys', label: 'API-ключи', Icon: KeyRound, terms: 'openai tavily brave postmypost токен' },
] as const

type Section = typeof tabs[number]['id']
function SettingsMenu({ tab, select, desktop, close }: {
  tab: Section; select: (id: Section) => void; desktop: boolean; close: () => void
}) {
  const [query, search] = useState('')
  const matches = tabs.filter(t => (t.label + ' ' + t.terms).toLowerCase().includes(query.trim().toLowerCase()))
  function navigate(id: Section) { select(id); search('') }
  return <nav className="settings-tabs" aria-label="Раздел настроек">
    <button className="settings-back drag" aria-label="Вернуться в приложение" title="Вернуться в приложение"
      type="button" onClick={close}><ArrowLeft size={17}/><span>Вернуться в приложение</span></button>
    <div className="settings-filter">
      <Search size={16}/>
      <input placeholder="Поиск настроек" value={query} aria-label="Поиск настроек"
        onChange={e => search(e.target.value)} onKeyDown={e => {
          if (e.key === 'Escape' && query) { e.preventDefault(); search('') }
          if (e.key === 'Enter' && matches.length && (desktop || ['engine', 'appearance'].includes(matches[0].id))) navigate(matches[0].id)
        }}/>
      {query && <button aria-label="Очистить поиск" onClick={() => search('')}><X size={14}/></button>}
    </div>
    {['Приложение', 'Подключения'].map((group, i) => {
      const entries = matches.filter(t => (t.id === 'keys' || t.id === 'mcp') === Boolean(i))
      return !!entries.length && <div key={group} className="settings-group">
        <p>{group}</p>
        {entries.map(({ id, label, Icon }) => <Button key={id} onClick={() => navigate(id)} aria-pressed={tab === id}
          aria-label={label} title={label} disabled={!desktop && id !== 'engine' && id !== 'appearance'}><Icon size={17}/><span>{label}</span></Button>)}
      </div>
    })}
    {!matches.length && <p className="hint p-2">Раздел не найден</p>}
  </nav>
}
const modes: { id: Mode; label: string }[] = [
  { id: 'codex', label: 'Codex CLI (Plus)' }, { id: 'api', label: 'OpenAI API Key' }, { id: 'demo', label: 'Демо-режим' },
]
const services: { name: KeyName; title: string; caption: string }[] = [
  { name: 'openai', title: 'OpenAI API Key', caption: 'Запросы через Codex CLI с отдельной оплатой API' },
  { name: 'tavily', title: 'Tavily Search', caption: 'Поиск и извлечение текста веб-страниц' },
  { name: 'brave', title: 'Brave Search', caption: 'Поиск в интернете через Brave MCP' },
  { name: 'postmypost', title: 'Postmypost', caption: 'Автопостинг и аналитика через Postmypost MCP' },
]

function ApiKeys({ keys, update }: { keys?: KeyState; update: (data: KeyState) => void }) {
  const [active, edit] = useState<KeyName>()
  const [value, setValue] = useState('')
  const [confirm, setConfirm] = useState<KeyName>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(name: KeyName, secret: string | null) {
    setBusy(true)
    setError('')
    try {
      update(await window.desktop!.connectors.key(name, secret))
      edit(undefined)
      setValue('')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false); setConfirm(undefined) }
  }
  return <section className="settings-stack">
    <div className="settings-info"><LockKeyhole size={17}/>Ключи зашифрованы средствами ОС. Сохранённые значения нельзя просмотреть в приложении.</div>
    {services.map(service => {
      const { name, title, caption } = service
      const stored = keys?.[name]
      return <div key={name} className="connector-card">
        <div className="connector-row">
          <div className="provider-mark">{title[0]}</div>
          <div className="min-w-0 flex-1">
            <h3>{title}{stored && <span className="saved-key"><CircleCheck size={12}/>Сохранён</span>}</h3>
            <p>{caption}</p>
          </div>
          {stored && <IconButton title={`Удалить ключ ${title}`} disabled={busy} onClick={() => setConfirm(name)}><Trash2 size={16}/></IconButton>}
          <Button className="secondary compact-btn" disabled={busy} aria-label={`${stored ? 'Заменить' : 'Добавить'} ключ ${title}`}
            onClick={() => { setError(''); edit(active === name ? undefined : name); setValue('') }}>
            {active === name ? 'Отмена' : stored ? 'Заменить' : 'Добавить'}
          </Button>
        </div>
        {active === name && <form className="secret-entry" onSubmit={e => { e.preventDefault(); void save(name, value.trim()) }}>
          <input autoFocus type="password" autoComplete="new-password" aria-label={`Ключ ${title}`} placeholder="Вставьте новый ключ"
            value={value} onChange={e => setValue(e.target.value)} maxLength={8192}/>
          <Button type="submit" className="primary compact-btn" disabled={!value.trim() || busy}>Сохранить</Button>
        </form>}
      </div>
    })}
    {error && <p role="alert" className="settings-error">{error}</p>}
    {confirm && <Confirm title="Удалить ключ?" label="Удалить"
      text="Приложение больше не сможет использовать этот ключ. В кабинете провайдера ключ останется действующим."
      onConfirm={() => void save(confirm, null)} onClose={() => setConfirm(undefined)}/>}
  </section>
}

export function Settings({ store, onClose, onReset, updates }: { updates: UpdateState; store: Store; onClose: () => void; onReset: () => void }) {
  const [tab, select] = useState<typeof tabs[number]['id']>('engine')
  const [confirm, setConfirm] = useState(false)
  const [status, setStatus] = useState<CliStatus>()
  const [keys, setKeys] = useState<KeyState>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [checking, setChecking] = useState(false)
  const cli = window.desktop?.codex
  const loggedIn = status?.authorized
  const mode = store.mode

  async function checkStatus(login = false) {
    if (!cli) return
    setError('')
    if (login) setPending(true)
    else setChecking(true)
    try { setStatus(await (login ? cli.login() : cli.status())) }
    catch (e) { setError((e as Error).message) }
    finally { setPending(false); setChecking(false) }
  }
  async function refreshKeys() {
    try { setKeys(await window.desktop!.connectors.keys()) }
    catch (e) { setError((e as Error).message) }
  }
  useEffect(() => {
    void checkStatus()
    if (cli) void refreshKeys()
  }, [])
  useEffect(() => {
    if (!status?.loginPending || pending || !cli) return
    const timer = setTimeout(() => { void checkStatus() }, 2000)
    return () => clearTimeout(timer)
  }, [status, pending, cli])

  return <Modal title="Настройки" onClose={onClose} page>
    <div className="settings-panel">
      <SettingsMenu tab={tab} select={select} desktop={!!cli} close={onClose}/>
      <div className="settings-main">
        <div className="settings-chrome drag"><WindowControls/></div>
        <div key={tab} className="settings-scroll">
          <div className="settings-body">
          <header className="settings-heading">
            <h2>{tabs.find(t => t.id === tab)?.label}</h2>
            <IconButton title="Закрыть" onClick={onClose}><X size={18}/></IconButton>
          </header>
      {error && <p role="alert" className="settings-error">{error}</p>}
      {tab === 'engine' && <section className="settings-stack">
        <div>
          <h3 className="section-heading">Режим работы</h3>
          <div className="mode-selector">
            {modes.map(({ id, label }) => <Button key={id} onClick={() => store.setMode(id)} aria-pressed={mode === id}
              disabled={!cli && id !== 'demo'}><i>{mode === id && <Check size={11}/>}</i>{label}</Button>)}
          </div>
          <p className="hint">{!cli ? 'Работа с Codex и ключами доступна в десктопном приложении.' :
            mode === 'demo' ? 'Ответы имитируются локально. Переписка деморежима хранится отдельно.' :
            mode === 'api' ? 'Используется ключ OpenAI только для этого запуска CLI. Вход в ChatGPT сохранится.' :
            'Чат и генерация изображений используют лимиты ChatGPT. В контекст чата входят последние 14 сообщений.'}</p>
        </div>
        {cli && <div className="engine-frame">
          <div className="flex items-center gap-3">
            <div className="provider-mark"><Terminal size={20}/></div>
            <div className="min-w-0 flex-1">
              <h3>Codex CLI {status?.version && <span className="version">{status.version}</span>}</h3>
              <p className="truncate" title={status?.path}>{status?.path || (checking ? 'Поиск CLI…' : 'Установите с помощью npm install -g @openai/codex')}</p>
            </div>
            <IconButton title="Проверить подключение" disabled={pending || checking} onClick={() => void checkStatus()}>
              <RefreshCw size={17} className={checking ? 'animate-spin' : ''}/>
            </IconButton>
          </div>
          <div className="connection-state">
            <span data-ok={status?.installed}><i/>{!status ? 'Проверяем…' : status.installed ? 'Установлен' : 'Не найден'}</span>
            <span data-ok={loggedIn}><i/>{pending || status?.loginPending ? 'Ожидание браузера' : loggedIn ? 'Авторизован через ChatGPT' :
              status?.method === 'key' ? 'CLI использует API-ключ' : 'Требуется вход'}</span>
          </div>
          {mode === 'api' ? <Button className="secondary compact-btn" onClick={() => select('keys')}>
            <KeyRound size={16}/>{keys?.openai ? 'Ключ OpenAI сохранён' : 'Добавить ключ OpenAI'}<ChevronRight size={14}/>
          </Button> : <Button className={`${loggedIn ? 'secondary' : 'primary'} compact-btn`}
            disabled={pending || checking || !status?.installed || status?.loginPending} onClick={() => void checkStatus(true)}>
            {pending ? <LoaderCircle size={16} className="animate-spin"/> : <LogIn size={16}/>}Войти через ChatGPT Plus<ArrowUpRight size={14}/>
          </Button>}
        </div>}
        {cli && <UpdatePanel state={updates}/>}
      </section>}
      {tab === 'appearance' && <AppearancePanel/>}
      {tab === 'agents' && <AgentSettings onClose={onClose}/>}
      {tab === 'skills' && <SkillsPanel/>}
      {tab === 'mcp' && <McpPanel keys={keys} onKeys={() => select('keys')} refreshKeys={refreshKeys}/>}
      {tab === 'keys' && <ApiKeys keys={keys} update={setKeys}/>}
      {tab !== 'appearance' && <footer className="form-footer">
        {tab === 'engine' ? <Button className="delete-agent" onClick={() => setConfirm(true)}>
          <RotateCcw size={15}/>Сбросить данные</Button> : <span className="text-muted mr-auto text-xs">
            {tab === 'agents' || tab === 'skills' ? 'Изменения применяются к новым запросам' : 'Ключи хранятся на этом устройстве'}
          </span>}
        {tab === 'agents' ? <Button type="submit" form="agent-settings" className="primary compact-btn">Готово</Button> :
          <Button className="primary compact-btn" onClick={onClose}>Готово</Button>}
      </footer>}
          </div>
        </div>
      </div>
    </div>
    {confirm && <Confirm title="Сбросить данные?" text="Будут удалены чаты обоих режимов и изменения агентов. Вход в ChatGPT, ключи и конфигурация MCP сохранятся." label="Сбросить"
      onClose={() => setConfirm(false)} onConfirm={onReset}/>}
  </Modal>
}
