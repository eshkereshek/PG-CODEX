import { UpdateDialog, useUpdates } from './components/Updates'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertCircle, X } from 'lucide-react'
import { Sidebar } from './components/Sidebar'
import { Header, WindowControls } from './components/Header'
import { Thread } from './components/Thread'
import { blank, Composer, type Draft } from './components/Composer'
import { AgentBuilderModal } from './components/AgentBuilderModal'
import { AvatarPicker } from './components/AvatarPicker'
import { Settings } from './components/Settings'
import { ScriptModal } from './components/Script'
import { Confirm } from './components/UI'
import { team, useWorkspace } from './services/workspace'
import './responsive.css'

type Overlay = 'create' | 'edit' | 'avatar' | 'settings' | 'clear' | 'script' | null
const narrowWindow = window.matchMedia('(max-width: 849px)')

export function App() {
  const updates = useUpdates()
  const store = useWorkspace()
  const { current, selected, error, setError, storageError } = store
  const draftId = (store.mode === 'demo' ? 'demo.' : 'live.') + current
  const [dialog, show] = useState<Overlay>(null)
  const [narrow, setNarrow] = useState(narrowWindow.matches)
  const [drawer, setDrawer] = useState(false)
  const main = useRef<HTMLElement>(null)
  const [search, setSearch] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const close = () => show(null)
  const create = () => { setDrawer(false); show('create') }
  const closeSearch = () => setSearch(false)

  function dismissDrawer() {
    setDrawer(false)
    requestAnimationFrame(() => document.getElementById('open-sidebar')?.focus())
  }
  useLayoutEffect(() => {
    const resize = () => { setNarrow(narrowWindow.matches); setDrawer(false) }
    narrowWindow.addEventListener('change', resize)
    resize()
    return () => narrowWindow.removeEventListener('change', resize)
  }, [])
  useLayoutEffect(() => {
    if (main.current) main.current.inert = drawer
  }, [drawer])
  useEffect(() => { setSearch(false) }, [current])
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 6500)
    return () => clearTimeout(timer)
  }, [error, setError])
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (dialog) return
      if (event.key === 'Escape' && drawer) { dismissDrawer(); return }
      if (event.key === 'Escape') setSearch(false)
      if (!event.metaKey && !event.ctrlKey) return
      if (event.code === 'KeyF') { event.preventDefault(); setDrawer(false); setSearch(true) }
      if (event.code === 'Comma') { event.preventDefault(); setDrawer(false); show('settings') }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [dialog, drawer])

  return <div className="shell flex h-full bg-graphite">
    {narrow && window.desktop && <div className="compact-titlebar drag">
      <span>Pagrysha Codex</span><WindowControls/>
    </div>}
    {drawer && <button className="drawer-shade" tabIndex={-1} aria-label="Вернуться к чату" onClick={dismissDrawer}/>}
    <Sidebar store={store} updates={updates} drawerOpen={drawer} onDismiss={dismissDrawer}
      onSelect={id => { store.select(id); setDrawer(false) }}
      onNew={create} onSettings={() => { setDrawer(false); show('settings') }}
      onBrief={() => {
        setDrawer(false)
        store.select(team)
        closeSearch()
        if (!store.send({ chat: team, action: 'brief' })) setError('Команда уже отвечает. Дождитесь ответа или остановите его.')
      }}/>
    <main ref={main} className="relative min-w-0 flex-1 flex flex-col overflow-hidden isolate">
      <Header key={current} store={store} onSearch={() => setSearch(!search)} onNew={create}
        onOpenDrawer={narrow ? () => setDrawer(true) : undefined} drawerOpen={drawer}
        onEdit={() => show('edit')} onAvatar={() => show('avatar')} onClear={() => show('clear')}/>
      <Thread key={`thread-${draftId}`} store={store} search={search} closeSearch={closeSearch} onOpen={() => show('script')}/>
      <Composer key={`composer-${draftId}`} store={store} draft={drafts[draftId] ?? blank}
        hidden={!!dialog || search || drawer} onSend={closeSearch}
        change={draft => setDrafts(all => ({ ...all, [draftId]: draft }))}/>
      {(error || storageError) && <div role="alert" className="toast">
        <AlertCircle size={17} className="text-gold"/>
        {error || 'Место в хранилище закончилось. Новые изменения не сохранены. Освободите место в истории чатов.'}
        {error && <button aria-label="Скрыть" onClick={() => setError('')}><X size={15}/></button>}
      </div>}
    </main>
    {dialog === 'avatar' && selected && <AvatarPicker name={selected.name} initial={selected.avatar}
      onDone={avatar => { if (avatar !== selected.avatar) store.saveAgent({ ...selected, avatar }); close() }}/>}
    {(dialog === 'edit' || dialog === 'create') && <AgentBuilderModal agent={dialog === 'edit' ? selected : undefined}
      onClose={close} onSave={agent => { store.saveAgent(agent); close() }}
      onDelete={id => {
        store.deleteAgent(id)
        setDrafts(all => { const next = { ...all }; delete next['demo.' + id]; delete next['live.' + id]; return next })
        close()
      }}/>}
    {dialog === 'settings' && <Settings updates={updates} store={store} onClose={close}
      onReset={() => { store.reset(); setDrafts({}); closeSearch(); close() }}/>}
    {updates.show && (!dialog || dialog === 'settings') && <UpdateDialog state={updates}
      working={!!Object.keys(store.working).length}
      hasDraft={Object.values(drafts).some(draft => !!draft.text.trim() || !!draft.files.length)}/>}
    {dialog === 'script' && <ScriptModal onClose={close}/>}
    {dialog === 'clear' && <Confirm title="Очистить чат?" label="Очистить" onClose={close}
      text="Все сообщения этого чата будут удалены с устройства. Вернуть их не получится."
      onConfirm={() => { store.clear(); closeSearch(); close() }}/>}
  </div>
}
