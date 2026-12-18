import { memo, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity, ArrowDown, CalendarPlus, Check, CheckCheck, ChevronDown, CircleCheck, Clapperboard,
  Copy, FolderOpen, Lightbulb, Link2, Search, Sparkles, TrendingUp, Wallet, X,
} from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { actionLabels, type Action, type Message } from '../services/agentProvider'
import type { Store } from '../services/workspace'
import { DotsAvatar, palette } from './DotsAvatar'
import { Button, IconButton } from './UI'
import { ScriptCard } from './Script'
import { FileIcon, sizeLabel } from './Attachments'
import type { MediaRef } from '../bridge'

const videoBadge = '🎬 GPT-6.3 Astra • High'

function MediaPreview({ item, onError }: { item: MediaRef; onError: (message: string) => void }) {
  const [unavailable, setUnavailable] = useState(false)
  const [copied, setCopied] = useState(false)
  const video = item.type === 'video'
  const src = 'pgmedia://asset/' + item.key
  async function act(action: 'copy' | 'reveal') {
    try {
      await window.desktop!.media[action](item.key)
      if (action === 'copy') {
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      }
    } catch { onError('Файл недоступен. Проверьте рабочую папку и имя файла.') }
  }
  return <figure className="media-preview">
    {unavailable ? <p className="hint">Не удалось открыть превью. Проверьте файл и рабочую папку.</p> :
      video ? <video controls playsInline preload="metadata" src={src} onError={() => setUnavailable(true)}/> :
        <img src={src} alt={item.name} onError={() => setUnavailable(true)}/>}
    <figcaption className="flex items-center flex-wrap gap-2">
      <Button className="chip" onClick={() => void act('reveal')}><FolderOpen size={15}/>{video ? 'Показать в папке' : 'Открыть в папке'}</Button>
      {!video && <Button className="chip" onClick={() => void act('copy')}>{copied ? <Check size={15}/> : <Copy size={15}/>}{copied ? 'Скопировано' : 'Копировать'}</Button>}
      <span className="truncate min-w-0 flex-1" title={item.name}>{item.name}</span>
    </figcaption>
  </figure>
}

const icons = {
  trends: TrendingUp, hooks: Lightbulb, plan: CalendarPlus, script: Clapperboard,
  budget: Wallet, more: Sparkles, brief: CalendarPlus, intro: Sparkles,
}

const fmt = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' })
const today = (at: number) => new Date(at).toDateString() === new Date().toDateString()
const plugins = [remarkGfm]

function Trace({ message }: { message: Message }) {
  const [expanded, setExpanded] = useState(false)
  return <>
    <button className="trace-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Activity size={14}/>Ход работы ({message.elapsed}s)
      <ChevronDown size={14} className={expanded ? 'rotate-180' : ''}/>
    </button>
    <AnimatePresence initial={false}>
      {expanded && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
        exit={{ height: 0, opacity: 0 }} transition={{ duration: .2 }} className="trace">
        <ul>{message.trace?.map((row, i) => <li key={i}><CircleCheck size={14}/>{row}</li>)}</ul>
      </motion.div>}
    </AnimatePresence>
  </>
}

function WebLink({ href, children, onError }: { href?: string; children?: ReactNode; onError: (message: string) => void }) {
  if (!href || !/^https?:\/\//i.test(href) || !URL.canParse(href)) return <>{children}</>
  const url = new URL(href)
  if (url.username || url.password) return <>{children}</>
  const domain = url.hostname.replace(/^www\./, '')
  const label = !children || (typeof children === 'string' && /^(https?:\/\/|www\.)/i.test(children)) ? domain : children
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!window.desktop) return
    event.preventDefault()
    if (event.button === 0 || event.button === 1) {
      void window.desktop.openExternal(url.href).catch(() => onError('Не удалось открыть ссылку в браузере.'))
    }
  }
  return <a className="web-chip rounded-full" href={url.href} title={url.href} onClick={open} onAuxClick={open}
    target="_blank" rel="noopener noreferrer">
    <Link2 size={14}/><span className="truncate">{label}</span>
  </a>
}

const Content = memo(function Content({ text, onError }: { text: string; onError: (message: string) => void }) {
  return <div className="markdown">
    <Markdown remarkPlugins={plugins} skipHtml components={{
      img: ({ alt }) => <em>{alt}</em>,
      a: ({ children, href }) => <WebLink href={href} onError={onError}>{children}</WebLink>,
    }}>{text}</Markdown>
  </div>
})

function QuickAction({ action, store, from, source }: { action: Action; store: Store; from?: string; source?: Message }) {
  const target = { plan: 'vasya', hooks: 'petya', trends: 'ivan', budget: 'igor', script: 'petya', brief: '', more: from, intro: from }[action]
  if (target && !store.agents.some(agent => agent.id === target)) return null
  const Icon = icons[action]
  if (source && from === 'ivan' && store.current === 'ivan' && action === 'script') {
    const producer = store.agents.find(agent => agent.id === 'petya')!
    return <Button className="chip" disabled={!!store.working.petya} onClick={() => {
      if (store.send({ chat: 'petya', action, source, text: 'Подготовь сценарий Reels по переданному материалу. Укажи источник и опиши два параллельных кадра.' })) store.select('petya')
    }}><Icon size={15}/>Сценарий · {producer.name}</Button>
  }
  return <Button className="chip" disabled={!!store.working[store.current]}
    onClick={() => store.send({ action, to: store.selected?.id || target })}>
    <Icon size={15}/>{actionLabels[action]}
  </Button>
}

function Bubble({ message: m, store, onOpen }: { message: Message; store: Store; onOpen: () => void }) {
  const speaker = store.agents.find(a => a.id === m.speaker?.id) || m.speaker
  return <motion.article initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
    transition={{ duration: .26, ease: 'easeOut' }} className={speaker ? 'agent-row' : 'user-row'}>
    {speaker ? <>
      <DotsAvatar size={49} avatar={speaker.avatar} status={m === store.messages.at(-1) ? store.statusOf(speaker.id) : undefined} className="message-avatar"/>
      <div className="agent-bubble">
        <div className="bubble-header">
          <span className="truncate font-semibold" style={{ color: `color-mix(in srgb, ${palette[speaker.avatar.color][4]} var(--speaker-tint), var(--fg-primary))` }}>{speaker.name}</span>
          <time>{fmt.format(m.at)}</time>
          {!!m.trace?.length && <Trace message={m}/>}
        </div>
        {m.videoMode && <div className="video-badge">{videoBadge}</div>}
        <Content text={m.text} onError={store.setError}/>
        {m.media?.map(item => <MediaPreview key={item.key} item={item} onError={store.setError}/>)}
        {m.document && <ScriptCard onOpen={onOpen}/>}
        {m.tasks && <div className="tasks">{m.tasks.map((task, i) => <button key={i}
          role="checkbox" aria-checked={task.done} onClick={() => store.toggleTask(m.id, i)}>
          <span>{task.done && <Check size={13} strokeWidth={3}/>}</span>{task.text}
        </button>)}</div>}
        {!!m.actions?.length && <div className="quick-actions">
          {m.actions.map(a => <QuickAction key={a} action={a} store={store} from={speaker.id} source={m}/>)}
        </div>}
      </div>
    </> : <div className="user-bubble bg-gold text-[color:var(--on-accent)] rounded-2xl rounded-br-sm">
      <div className="min-w-0">
        {m.files?.map((file, i) => <span key={i} className="sent-file">
          <FileIcon name={file.name} size={16}/><span className="truncate">{file.name}</span> · {sizeLabel(file.size)}
        </span>)}
        {m.text && <Content text={m.text} onError={store.setError}/>}
      </div>
      <time>{fmt.format(m.at)}<CheckCheck size={15}/></time>
    </div>}
  </motion.article>
}

function Welcome({ store }: { store: Store }) {
  const agent = store.selected
  const suggestions: Record<string, Action[]> = {
    ivan: ['trends', 'hooks'], petya: ['script', 'hooks'], vasya: ['plan'], igor: ['budget'],
    team: ['brief'],
  }
  return <div className="welcome">
    <div className="flex items-center justify-center">
      {(agent ? [agent] : store.agents.slice(0, 5)).map(a => <DotsAvatar key={a.id} size={agent ? 120 : 70} avatar={a.avatar} live/>)}
    </div>
    <h2 className="mt-4 text-2xl font-semibold tracking-tight">{agent ? agent.name : 'Общий чат команды'}</h2>
    <p className="mt-2 text-[14px] text-muted">{agent ? agent.role : 'Задайте вопрос команде или обратитесь к агенту по имени'}</p>
    <div className="quick-actions justify-center">
      {(suggestions[store.current] || ['intro']).map(a => <QuickAction action={a} store={store} key={a}/>)}
    </div>
  </div>
}

export function Thread({ store, onOpen, search, closeSearch }: {
  store: Store; onOpen: () => void; search: boolean; closeSearch: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [down, setDown] = useState(false)
  const { current, working, messages, agents } = store
  const job = working[current]
  const typing = job?.status === 'thinking' && (job.agent === 'team'
    ? { name: 'Команда', avatar: agents[0].avatar } : agents.find(a => a.id === job.agent))
  const term = search ? query.trim().toLowerCase() : ''
  const shown = !term ? messages : messages.filter(m =>
    [m.text, m.speaker?.name, m.document && 'Утро без усталости', ...m.files?.map(f => f.name) || [],
      ...m.tasks?.map(t => t.text) || []].filter(Boolean).join(' ').toLowerCase().includes(term))
  useLayoutEffect(() => {
    if (!search) setQuery('')
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [search, messages.length, !!typing])
  return <>
    {search && <div className="search-row">
      <Search size={17}/><input autoFocus aria-label="Поиск по сообщениям" placeholder="Поиск по сообщениям"
        value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') closeSearch() }}/>
      <span>{shown.length}</span><IconButton title="Закрыть поиск" onClick={closeSearch}><X size={17}/></IconButton>
    </div>}
    <div className="relative isolate min-h-0 flex-1 overflow-hidden">
      <div className="thread" ref={box} onScroll={e => {
        const node = e.currentTarget
        setDown(node.scrollHeight - node.clientHeight - node.scrollTop > 145)
      }}>
        <div className="thread-inner">
          {!shown.length && (term ? <div className="welcome text-muted">Сообщений не найдено</div> : <Welcome store={store}/>)}
          {shown.map((m, i) => {
            const divider = !i || new Date(m.at).toDateString() !== new Date(shown[i-1].at).toDateString()
            return <div key={m.id} className="message">
              {divider && <div className="date-line">{today(m.at) ? 'Сегодня, ' : ''}{date.format(m.at)}</div>}
              <Bubble message={m} store={store} onOpen={onOpen}/>
            </div>
          })}
          {!term && typing && <div className="agent-row typing" role="status">
            <DotsAvatar size={43} avatar={typing.avatar} status="thinking"/>
            <div className="live-trace">
              <span>{typing.name} думает<i/><i/><i/></span>
              {job.steps?.some(step => step.endsWith(videoBadge)) && <div className="video-badge">{videoBadge}</div>}
              {!!job.steps?.length && <details>
                <summary><Activity size={13}/>{job.steps.at(-1)}<ChevronDown size={13}/></summary>
                <ul>{job.steps.slice(0, -1).map((step, index) => <li key={index}>{step}</li>)}</ul>
              </details>}
            </div>
          </div>}
        </div>
      </div>
      {down && <IconButton title="К последнему сообщению" className="jump" onClick={() =>
        box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })}><ArrowDown size={18}/></IconButton>}
    </div>
  </>
}
