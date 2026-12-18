import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Clapperboard, FolderSearch, ImagePlus, LoaderCircle, Mic, Square, X } from 'lucide-react'
import type { Attachment, FileCategory } from '../bridge'
import { AttachMenu, FileIcon, ProjectSources, sizeLabel } from './Attachments'
import type { Store } from '../services/workspace'
import { startDictation } from '../services/dictation'
import { Button, IconButton } from './UI'

export type Draft = { text: string; files: Attachment[] }
export const blank: Draft = { text: '', files: [] }

export function Composer({ store, draft, change, onSend, hidden }: {
  store: Store; draft: Draft; change: (draft: Draft) => void; onSend: () => void; hidden: boolean
}) {
  const { current, working, selected, send, stop, setError } = store
  const picker = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const session = useRef<ReturnType<typeof startDictation>>()
  const [voice, setVoice] = useState<'idle' | 'loading' | 'recording'>('idle')
  const [volume, level] = useState(0)
  const [reading, setReading] = useState(false)
  const [project, setProject] = useState(false)
  const mounted = useRef(true)
  const busy = !!working[current]
  const { text, files } = draft

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      session.current?.cancel()
    }
  }, [])
  useEffect(() => {
    if (hidden) session.current?.cancel()
    else input.current?.focus()
  }, [hidden])
  useLayoutEffect(() => {
    const field = input.current!
    field.style.height = '0px'
    field.style.height = Math.min(115, field.scrollHeight) + 'px'
  }, [text])

  function submit() {
    if (busy || reading || voice !== 'idle') return
    if (send({ text, files })) {
      change(blank)
      onSend()
    }
    input.current?.focus()
  }
  async function attach(source: FileCategory | FileList | null, accept = '') {
    if (!source || reading || voice !== 'idle') return
    const remaining = 5 - files.length
    if (!remaining || (typeof source !== 'string' && source.length > remaining))
      return setError('К сообщению можно прикрепить до пяти файлов.')
    if (typeof source === 'string' && !window.desktop) {
      picker.current!.accept = accept
      return picker.current!.click()
    }
    setReading(true)
    try {
      const added = typeof source === 'string' ? await window.desktop!.pickFiles(source, remaining) :
        await Promise.all(Array.from(source, async file => ({
          name: file.name, size: file.size, path: window.desktop?.pathForFile(file) || undefined,
          text: file.type.startsWith('text/') || /\.(md|json|csv|txt)$/i.test(file.name)
            ? await file.slice(0, 10000).text() : undefined,
        })))
      if (mounted.current && added.length) change({ text, files: [...files, ...added] })
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.') }
    finally { setReading(false); requestAnimationFrame(() => input.current?.focus()) }
  }
  function toggleVoice() {
    if (voice !== 'idle') return session.current?.stop()
    const prefix = text.trimEnd()
    level(0)
    setVoice('loading')
    session.current = startDictation({
      level,
      ready: () => setVoice('recording'),
      change: value => change({ text: [prefix, value].filter(Boolean).join(' '), files }),
      end: error => {
        if (!mounted.current) return
        setVoice('idle')
        session.current = undefined
        if (error) setError(error)
        input.current?.focus()
      },
    })
  }
  const placeholder = voice === 'loading' ? 'Подготовка диктовки…' : voice === 'recording' ? 'Слушаю…' :
    selected ? 'Напишите сообщение…' : 'Напишите команде…'
  function prepare(prompt: string) {
    change({ files, text: prompt + text.replace(/^(Смонтируй Reels|Сделай обложку)[:\s]*/i, '') })
    input.current?.focus()
  }
  return <div className="composer-wrap">
    <div className="composer" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void attach(e.dataTransfer.files) }}>
      {current === 'petya' && !busy && voice === 'idle' && <div className="creative-actions">
        <Button className="chip" onClick={() => prepare('Смонтируй Reels: ')}><Clapperboard size={15}/>Смонтировать Reels</Button>
        <Button className="chip" onClick={() => prepare('Сделай обложку: ')}><ImagePlus size={15}/>Сделать обложку / картинку</Button>
        {window.desktop?.media && <Button className="chip project-open" aria-label="Исходники проекта"
          title="Исходники проекта" disabled={reading} onClick={() => setProject(true)}>
          <FolderSearch size={15}/><span>Исходники проекта</span>
        </Button>}
      </div>}
      {project && <ProjectSources files={files} close={() => setProject(false)} onPick={items => {
        change({ files: items, text: text || 'Смонтируй Reels: ' })
        setProject(false)
        requestAnimationFrame(() => input.current?.focus())
      }}/>}
      {!!files.length && <div className="files">
        {files.map((f, i) => <span key={i} title={f.path || f.name}>
          <span className="file-icon"><FileIcon name={f.name}/></span>
          <span className="min-w-0"><span className="block truncate">{f.name}</span><small>{sizeLabel(f.size)}</small></span>
          <button aria-label={`Убрать ${f.name}`} disabled={voice !== 'idle' || reading}
            onClick={() => change({ text, files: files.filter((_, n) => n !== i) })}><X size={14}/></button>
        </span>)}
      </div>}
      <div className="composer-inner rounded-full">
        <input ref={picker} type="file" multiple hidden onChange={e => { void attach(e.target.files); e.target.value = '' }}/>
        <AttachMenu disabled={voice !== 'idle' || reading} choose={attach}/>
        <textarea value={text} ref={input} rows={1} placeholder={placeholder} aria-label="Сообщение"
          readOnly={voice !== 'idle' || reading} maxLength={24000}
          onChange={e => change({ files, text: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}/>
        {voice === 'recording' && <span className="voice-level" title="Уровень микрофона">
          {[.55, 1, .75].map(k => <i key={k} style={{ height: 3 + volume * k * 23 }}/>)}
        </span>}
        <IconButton title={voice === 'idle' ? 'Голосовой ввод' : 'Завершить диктовку'} disabled={reading}
          className={`mic ${voice}`} onClick={toggleVoice}>
          {voice === 'loading' ? <LoaderCircle className="animate-spin" size={20}/> : <Mic size={21}/>}
        </IconButton>
        <IconButton title={busy ? 'Остановить ответ' : 'Отправить'} className="send"
          disabled={!busy && (voice !== 'idle' || reading || (!text.trim() && !files.length))}
          onClick={busy ? () => stop() : submit}>
          {busy ? <Square size={15} fill="currentColor"/> : <ArrowUp size={23} strokeWidth={2.25}/>}
        </IconButton>
      </div>
    </div>
  </div>
}
