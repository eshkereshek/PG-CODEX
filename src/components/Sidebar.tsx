import { useState } from 'react'
import { ChevronDown, Plus, Settings, Sunrise, UsersRound, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Store } from '../services/workspace'
import { team } from '../services/workspace'
import { Button, IconButton } from './UI'
import { DotsAvatar } from './DotsAvatar'
import { UsageRing } from './UsageRing'
import { UpdateIndicator, type UpdateState } from './Updates'

function Logo() {
  return <svg viewBox="0 0 128 128" width="38" height="38" className="text-gold" aria-hidden="true">
    {Array.from({ length: 8 }, (_, i) =>
      <path key={i} transform={`rotate(${i * 45} 64 64)`} fill="currentColor"
        d="M66 54C66 44 66 31 70 23C74 15 86 17 89 24C93 35 81 47 66 54Z"/>)}
  </svg>
}

export function Sidebar({ store, updates, onNew, onSettings, onBrief, drawerOpen, onDismiss, onSelect }: {
  updates: UpdateState
  store: Store; onNew: () => void; onSettings: () => void; onBrief: () => void
  drawerOpen: boolean; onDismiss: () => void; onSelect: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const { current, agents, unread, statusOf } = store
  return (
    <aside id="sidebar" data-open={drawerOpen} className="sidebar bg-sidebar flex flex-col border-r border-line">
      <div className="brand drag flex items-center">
        <Logo/><span>Pagrysha <span className="font-medium text-muted">Codex</span></span>
        {drawerOpen && <IconButton autoFocus title="Закрыть боковое меню" className="ml-auto" onClick={onDismiss}><X size={19}/></IconButton>}
      </div>
      <div className="min-h-0 overflow-auto flex-1 px-4">
        <Button className="nav-row group-button" aria-current={current === team ? 'page' : undefined}
          onClick={() => onSelect(team)}>
          <UsersRound size={21}/><span>Общий чат команды</span>
          {unread.has(team) && <i className="unread"/>}
        </Button>
        <button type="button" className="section-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          Агенты <ChevronDown size={14} className={expanded ? '' : '-rotate-90'}/>
        </button>
        <AnimatePresence initial={false}>
          {expanded && <motion.div key="list" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: .2 }} className="overflow-hidden">
            {agents.map(agent => {
              const status = statusOf(agent.id)
              return <Button key={agent.id} className="contact nav-row" onClick={() => onSelect(agent.id)}
                aria-current={agent.id === current ? 'page' : undefined}>
                <span className="relative flex">
                  <DotsAvatar avatar={agent.avatar} status={status} size={46}/>
                  <span className={`status ${status}`} title={status === 'online' ? 'В сети' : status === 'thinking' ? 'Думает' : 'Говорит'}/>
                </span>
                <span className="min-w-0 flex flex-col gap-[3px]">
                  <span className="truncate font-semibold text-[14.5px]">{agent.name}</span>
                  <span title={agent.role} className={`line-clamp-2 text-[12px] leading-[1.25] ${status === 'online' ? 'text-muted' : 'text-gold'}`}>
                    {status === 'online' ? agent.role : status === 'thinking' ? 'Думает…' : 'Говорит…'}
                  </span>
                </span>
                {unread.has(agent.id) && <i className="unread"/>}
              </Button>
            })}
          </motion.div>}
        </AnimatePresence>
        <Button className="create-agent nav-row" onClick={onNew}>
          <span className="add-ring"><Plus size={18}/></span>Создать агента
        </Button>
      </div>
      <div className="sidebar-bottom">
        <Button className="nav-row brief" onClick={onBrief}>
          <Sunrise size={21} className="text-gold"/>Утренний брифинг
        </Button>
        <div className="sidebar-tools">
          <UpdateIndicator state={updates}/>
          <UsageRing mode={store.mode} working={Object.keys(store.working).length > 0}/>
          <Button className="nav-row" onClick={onSettings}>
            <Settings size={19}/>Настройки
            {!updates.release?.available && <kbd>{window.desktop?.platform === 'darwin' ? '⌘ ,' : 'Ctrl ,'}</kbd>}
          </Button>
        </div>
      </div>
    </aside>
  )
}
