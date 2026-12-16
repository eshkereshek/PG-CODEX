import { useState } from 'react'
import { Dices, Pencil, Trash2 } from 'lucide-react'
import { freshAvatar, isDefault, type Agent } from '../config/agents'
import { DotsAvatar } from './DotsAvatar'
import { AvatarPicker, randomAvatar } from './AvatarPicker'
import { Button, Confirm, IconButton, Modal } from './UI'

interface Props {
  agent?: Agent
  onSave: (agent: Agent) => void
  onDelete: (id: string) => void
  onClose: () => void
}

export function AgentBuilderModal({ agent, onSave, onDelete, onClose }: Props) {
  const [avatar, setAvatar] = useState(agent?.avatar || freshAvatar)
  const [name, setName] = useState(agent?.name || '')
  const [role, setRole] = useState(agent?.role || '')
  const [prompt, setPrompt] = useState(agent?.prompt || '')
  const [deleting, setDeleting] = useState(false)
  const [picking, setPicking] = useState(false)
  const valid = !!(name.trim() && role.trim() && prompt.trim())
  return <Modal title={agent ? 'Редактировать агента' : 'Создать агента'} onClose={onClose}>
    <form onSubmit={e => {
      e.preventDefault()
      if (valid) onSave({ id: agent?.id || crypto.randomUUID(), avatar, name: name.trim(), role: role.trim(), prompt: prompt.trim() })
    }}>
      <div className="builder-grid">
        <div className="preview">
          <button type="button" onClick={() => setPicking(true)} aria-label="Изменить аватар">
            <DotsAvatar size={98} avatar={avatar} live/>
            <span className="dot-pencil"><Pencil size={14}/></span>
          </button>
          {!avatar.photo && <IconButton title="Случайный аватар" className="absolute right-0 top-0"
            onClick={() => setAvatar(randomAvatar())}><Dices size={18}/></IconButton>}
        </div>
        <div className="flex flex-col gap-[18px]">
          <label>Имя агента
            <input autoFocus={!agent} value={name} onChange={e => setName(e.target.value)} placeholder="Например, Саша" required maxLength={28}/>
          </label>
          <label>Роль
            <input value={role} onChange={e => setRole(e.target.value)} placeholder="Монтажёр, таргетолог…" required maxLength={48}/>
          </label>
          <label className="flex-1 flex flex-col">Системный промпт
            <textarea className="flex-1" value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder="Опишите задачи агента, его стиль общения и то, как он будет работать с командой…" required maxLength={8000}/>
          </label>
        </div>
      </div>
      <footer className="form-footer">
        {agent && !isDefault(agent.id) && <Button className="delete-agent" onClick={() => setDeleting(true)}><Trash2 size={16}/>Удалить агента</Button>}
        <Button className="secondary" onClick={onClose}>Отмена</Button>
        <Button className="primary" type="submit" disabled={!valid}>{agent ? 'Сохранить' : 'Создать агента'}</Button>
      </footer>
    </form>
    {picking && <AvatarPicker name={name} initial={avatar} onDone={value => { setAvatar(value); setPicking(false) }}/>}
    {deleting && agent && <Confirm title="Удалить агента?" text={`Агент «${agent.name}» и его личный чат будут удалены. Сообщения в общем чате сохранятся.`}
      label="Удалить" onConfirm={() => onDelete(agent.id)} onClose={() => setDeleting(false)}/>}
  </Modal>
}
