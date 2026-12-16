import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { File, FileSpreadsheet, FileText, Film, Images, Plus } from 'lucide-react'
import type { FileCategory } from '../bridge'
import { IconButton } from './UI'

const options = [
  ['documents', 'Документы', 'pdf,doc,docx,txt,md', FileText],
  ['sheets', 'Таблицы', 'xlsx,xls,csv', FileSpreadsheet],
  ['media', 'Медиа / Видео', 'mp4,mov,png,jpg,jpeg,webp', Images],
  ['any', 'Любой файл', '', File],
] as const

export function FileIcon({ name, size = 18 }: { name: string; size?: number }) {
  const ext = name.split('.').pop()?.toLowerCase()
  const Icon = ext === 'mp4' || ext === 'mov' ? Film :
    options.find(([, , types]) => ext && types.split(',').includes(ext))?.[3] ?? File
  return <Icon size={size}/>
}

const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
export function sizeLabel(bytes: number) {
  let index = 0
  while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index++ }
  return bytes.toLocaleString('ru', { maximumFractionDigits: 1 }) + ' ' + units[index]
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
