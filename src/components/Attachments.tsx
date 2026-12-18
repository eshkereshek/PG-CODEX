import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, File, FileSpreadsheet, FileText, Film, Images, Music, Plus } from 'lucide-react'
import type { Attachment, FileCategory } from '../bridge'
import { Button, IconButton, Modal } from './UI'

const options = [
  ['documents', 'Документы', 'pdf,doc,docx,txt,md', FileText],
  ['sheets', 'Таблицы', 'xlsx,xls,csv', FileSpreadsheet],
  ['media', 'Медиа / Видео', 'mp4,mov,png,jpg,jpeg,webp', Images],
  ['any', 'Любой файл', '', File],
] as const

export function FileIcon({ name, size = 18 }: { name: string; size?: number }) {
  const ext = name.split('.').pop()?.toLowerCase()
  const Icon = /\.(mp4|mov|m4v|webm|avi|mkv|mts|m2ts|mpeg|mpg)$/i.test(name) ? Film :
    /\.(mp3|wav|flac|m4a|ogg|aac|opus)$/i.test(name) ? Music : /\.(srt|vtt)$/i.test(name) ? FileText :
    options.find(([, , types]) => ext && types.split(',').includes(ext))?.[3] ?? File
  return <Icon size={size}/>
}

const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
export function sizeLabel(bytes: number) {
  let index = 0
  while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index++ }
  return bytes.toLocaleString('ru', { maximumFractionDigits: 1 }) + ' ' + units[index]
}

export function ProjectSources({ files, onPick, close }: {
  files: Attachment[]; onPick: (items: Attachment[]) => void; close: () => void
}) {
  const [items, setItems] = useState<(Attachment & { label: string })[]>()
  const [selection, setSelection] = useState(files)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    void window.desktop!.media.sources().then(setItems).catch(() => setError('Не удалось открыть рабочую папку. Проверьте её в настройках агентов.'))
  }, [])
  const visible = items?.filter(item => item.label.toLowerCase().includes(filter.trim().toLowerCase()))
  return <Modal title="Исходники проекта" onClose={close}>
    <p className="text-[13px] leading-relaxed text-muted">Отметьте до пяти файлов. Если ничего не выбирать, Петя сам подберёт исходники из рабочей папки и её подпапок.</p>
    <input value={filter} onChange={event => setFilter(event.target.value)} className="mt-4"
      aria-label="Поиск исходников" placeholder="Имя файла или папки" autoFocus/>
    <div className="project-sources">
      {visible?.map(item => {
        const checked = selection.some(file => file.path === item.path)
        return <Button key={item.path} role="checkbox" aria-checked={checked} aria-label={item.label}
          disabled={!checked && selection.length >= 5} onClick={() => setSelection(checked
            ? selection.filter(file => file.path !== item.path) : [...selection, item])}>
          <FileIcon name={item.name}/>
          <span className="min-w-0 flex-1 text-left"><strong className="block font-medium truncate">{item.name}</strong>
            <small className="block truncate text-muted" title={item.label}>{sizeLabel(item.size)} · {item.label}</small>
          </span>
          {checked && <Check size={17}/>}
        </Button>
      })}
      {!visible?.length && <p className="text-[13px] text-muted py-4">{error || (!items ? 'Ищу материалы…' :
        items.length ? 'Ничего не найдено.' : 'В папке пока нет исходников. Добавьте видео, фото, музыку или субтитры.')}</p>}
    </div>
    <footer className="form-footer">
      <Button className="secondary" onClick={close}>Отмена</Button>
      <Button className="primary" onClick={() => onPick(selection)}>{selection.length ? 'Выбрать · ' + selection.length : 'Автоподбор'}</Button>
    </footer>
  </Modal>
}

export function AttachMenu({ disabled, choose }: {
  disabled: boolean; choose: (kind: FileCategory, accept: string) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        root.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div ref={root} className="relative">
    <IconButton title="Прикрепить файл" className="attach" disabled={disabled}
      aria-expanded={open} onClick={() => setOpen(!open)}><Plus size={23}/></IconButton>
    {open && <motion.div className="attach-menu" role="group" aria-label="Категория файла"
      initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .14 }}>
      {options.map(([kind, title, formats, Icon]) =>
        <button key={kind} type="button" aria-label={title} onClick={() => {
          setOpen(false)
          choose(kind, formats ? '.' + formats.replaceAll(',', ',.') : '')
        }}>
          <Icon size={18}/><span>{title}
            {formats && <small>{formats.replaceAll(',', ' · ').toUpperCase()}</small>}
          </span>
        </button>)}
    </motion.div>}
  </div>
}
