import { useEffect, useState } from 'react'
import { ChevronDown, Feather, FileText, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import type { SkillEdit, TextSkill } from '../bridge'
import { Button, Confirm, IconButton, Modal } from './UI'
import '../skills.css'

const customLimit = 12
type Draft = Pick<TextSkill, 'name' | 'text'> & { id?: string }

function SkillCard({ skill, busy, onToggle, onEdit, onRemove }: {
  skill: TextSkill; busy: boolean; onToggle: () => void; onEdit: () => void; onRemove: () => void
}) {
  const [expanded, setExpanded] = useState(skill.builtin)
  const Mark = skill.builtin ? Feather : FileText
  return <article className="connector-card skill-card" data-active={skill.enabled}>
    <div className="skill-row">
      <button type="button" className="skill-summary" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>
        <span className="provider-mark"><Mark size={18}/></span>
        <span className="skill-name">
          <strong>{skill.name}</strong>
          <small>{skill.builtin ? 'Встроенный навык' : 'Свой навык'}<ChevronDown size={13}/></small>
        </span>
      </button>
      {!skill.builtin && <div className="skill-actions">
        <IconButton title={`Изменить навык «${skill.name}»`} disabled={busy} onClick={onEdit}><Pencil size={15}/></IconButton>
        <IconButton title={`Удалить навык «${skill.name}»`} disabled={busy} onClick={onRemove}><Trash2 size={15}/></IconButton>
      </div>}
      <button type="button" role="switch" className="settings-switch" aria-label={skill.name}
        aria-checked={skill.enabled} disabled={busy} onClick={onToggle}><span/></button>
    </div>
    {expanded && <p className="skill-rule">{skill.text}</p>}
  </article>
}

export function SkillsPanel() {
  const api = window.desktop!.skills
  const [items, setItems] = useState<TextSkill[]>()
  const [draft, setDraft] = useState<Draft>()
  const [remove, setRemove] = useState<TextSkill>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setBusy(true)
    setError('')
    void api.read()
      .then(data => { if (active) setItems(data) })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Не удалось загрузить навыки.') })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [api, attempt])
  async function update(patch: SkillEdit) {
    setBusy(true)
    setError('')
    try {
      setItems(await api.edit(patch))
      setDraft(undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось обновить навыки.')
    } finally { setBusy(false) }
  }

  const count = items?.filter(item => !item.builtin).length ?? 0
  const alert = error && <p role="alert" className="settings-error">{error}</p>
  function closeEditor() {
    if (busy) return
    setError('')
    setDraft(undefined)
  }
  return <section className="settings-stack skills-panel">
    <div>
      <h3>Навыки и плагины (Skills)</h3>
      <p className="hint">Включённые правила действуют для всех агентов со следующего запроса. Нажмите на название, чтобы прочитать правило.</p>
    </div>
    {!draft && alert}
    {!items && (busy
      ? <LoaderCircle aria-label="Загрузка навыков" className="animate-spin mx-auto" size={18}/>
      : <Button className="secondary compact-btn" onClick={() => setAttempt(n => n + 1)}>Повторить загрузку</Button>)}
    {items?.map(skill => <SkillCard key={skill.id} skill={skill} busy={busy}
      onToggle={() => void update({ op: 'toggle', id: skill.id, enabled: !skill.enabled })}
      onEdit={() => { setError(''); setDraft({ id: skill.id, name: skill.name, text: skill.text }) }}
      onRemove={() => setRemove(skill)}/>)}
    {items && <Button className="new-server" disabled={busy || count >= customLimit}
      onClick={() => { setError(''); setDraft({ name: '', text: '' }) }}>
      {count >= customLimit ? 'Достигнут лимит в 12 навыков' : <><Plus size={16}/>Создать навык</>}
    </Button>}
    {draft && <Modal title={draft.id ? 'Изменить навык' : 'Создать навык'} onClose={closeEditor}>
      <form className="skill-editor" onSubmit={e => {
        e.preventDefault()
        if (!busy && draft.name.trim() && draft.text.trim()) {
          void update({ op: 'save', ...draft, name: draft.name.trim(), text: draft.text.trim() })
        }
      }}>
        <label>Название навыка
          <input required autoFocus maxLength={60} value={draft.name} disabled={busy}
            placeholder="Например, проверка источников" onChange={e => setDraft({ ...draft, name: e.target.value })}/>
        </label>
        <label>Текст навыка
          <textarea aria-label="Текст навыка" required maxLength={4000} value={draft.text} disabled={busy}
            placeholder="Указывай дату публикации каждого источника и давай прямую ссылку на материал."
            onChange={e => setDraft({ ...draft, text: e.target.value })}/>
        </label>
        <div className="skill-counter">{draft.text.length} / 4000</div>
        {alert}
        <footer className="form-footer">
          <Button className="secondary" disabled={busy} onClick={closeEditor}>Отмена</Button>
          <Button className="primary" type="submit" disabled={busy || !draft.text.trim() || !draft.name.trim()}>
            {busy && <LoaderCircle className="animate-spin" size={15}/>}Сохранить
          </Button>
        </footer>
      </form>
    </Modal>}
    {remove && <Confirm title="Удалить навык?" label="Удалить"
      text={`Навык «${remove.name}» будет удалён у всей команды. Вернуть его не получится.`}
      onClose={() => setRemove(undefined)} onConfirm={() => {
        setRemove(undefined)
        void update({ op: 'delete', id: remove.id })
      }}/>}
  </section>
}
