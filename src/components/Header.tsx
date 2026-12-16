import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Menu, Minus, Pencil, Search, Square, Trash2, UserRoundPlus, X } from 'lucide-react'
import { motion } from 'framer-motion'
import { countAgents } from '../config/agents'
import type { Store } from '../services/workspace'
import { DotsAvatar } from './DotsAvatar'
import { IconButton } from './UI'

export function WindowControls() {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => window.desktop?.onMaximized(setMaximized), [])
  if (!window.desktop || window.desktop.platform === 'darwin') return null
  return <div className="win-controls">
    <button aria-label="Свернуть" onClick={() => window.desktop?.control('minimize')}><Minus size={15}/></button>
    <button aria-label={maximized ? 'Восстановить' : 'Развернуть'} onClick={() => window.desktop?.control('maximize')}>
      {maximized ? <svg width="14" height="14" stroke="currentColor" fill="none"><path d="M4.5 4V1.5h8v8H10M1.5 4.5h8v8h-8Z"/></svg> : <Square size={12}/>}
    </button>
    <button aria-label="Закрыть окно" onClick={() => window.desktop?.control('close')}><X size={16}/></button>
  </div>
}

export function Header({ store, onEdit, onAvatar, onSearch, onClear, onNew, onOpenDrawer, drawerOpen }: {
  onAvatar: () => void
  store: Store; onEdit: () => void; onSearch: () => void; onClear: () => void; onNew: () => void
  onOpenDrawer?: () => void; drawerOpen: boolean
}) {
  const { agents, selected, statusOf, select } = store
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [menu])
  const status = selected && statusOf(selected.id)
  return <header className="topbar drag border-b border-line">
    {onOpenDrawer && <IconButton title="Открыть боковое меню" id="open-sidebar" onClick={onOpenDrawer}
      aria-controls="sidebar" aria-expanded={drawerOpen}><Menu size={21}/></IconButton>}
    <div className="chat-identity flex items-center gap-[15px] min-w-0 flex-1">
      {selected ? <button className="chat-avatar" aria-label="Выбрать аватар" title="Выбрать аватар" onClick={onAvatar}>
        <DotsAvatar avatar={selected.avatar} status={status} live size={58}/>
      </button> :
        <div className="gallery">
          {agents.slice(0, 5).map(a => <button key={a.id} onClick={() => select(a.id)} title={a.name} aria-label={`Чат с агентом ${a.name}`}>
            <DotsAvatar avatar={a.avatar} status={statusOf(a.id)} size={42}/>
          </button>)}
          {agents.length > 5 && <span>+{agents.length - 5}</span>}
        </div>}
      <div className="min-w-0">
        <h1 className="font-semibold text-[18px] tracking-[-.035em] truncate">{selected?.name || 'Общий чат команды'}</h1>
        <div className="flex gap-2 items-center text-[12.5px] text-muted mt-0.5">
          <i className={`presence ${status || 'online'}`}/>
          <span className="truncate">{selected
            ? `${status === 'thinking' ? 'Думает…' : status === 'speaking' ? 'Говорит…' : 'В сети'} · ${selected.role}`
            : `${countAgents(agents.length)} в сети`}</span>
          <span className="engine-label">·  {store.mode === 'demo' ? 'Демо' : store.mode === 'api' ? 'OpenAI API' : 'Codex CLI'}</span>
        </div>
      </div>
    </div>
    <div className="top-actions flex gap-1">
      <IconButton title="Поиск по чату" onClick={onSearch}><Search size={20}/></IconButton>
      {selected && <IconButton title="Редактировать агента" onClick={onEdit}><Pencil size={18}/></IconButton>}
      <div ref={menuRef} className="relative">
        <IconButton title="Меню чата" onClick={() => setMenu(!menu)} aria-expanded={menu}><Ellipsis size={23}/></IconButton>
        {menu && <motion.div className="popup" initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }}>
          {selected ? <button onClick={() => { setMenu(false); onEdit() }}><Pencil size={16}/>Редактировать агента</button>
            : <button onClick={() => { setMenu(false); onNew() }}><UserRoundPlus size={16}/>Создать агента</button>}
          <button className="text-red-300" disabled={!store.messages.length} onClick={() => { setMenu(false); onClear() }}>
            <Trash2 size={16}/>Очистить чат
          </button>
        </motion.div>}
      </div>
    </div>
    {!onOpenDrawer && <WindowControls/>}
  </header>
}
