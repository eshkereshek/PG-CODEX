import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, Download, RefreshCw, RotateCw } from 'lucide-react'
import type { Release } from '../bridge'
import { Button, Modal } from './UI'

const key = 'pagrysha.autoUpdate'
const backgroundKey = 'pagrysha.backgroundUpdate'
const installingLabel = 'Установка обновления…'

export function useUpdates() {
  const api = window.desktop?.updates
  const [auto, setAuto] = useState(() => localStorage.getItem(key) !== 'off')
  const [background, setBackground] = useState(() => localStorage.getItem(backgroundKey) !== 'off')
  const [version, setVersion] = useState('')
  const [release, setRelease] = useState<Release>()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [show, setShow] = useState(false)
  const [download, setDownload] = useState('')
  const [percent, setPercent] = useState<number>()
  const [prepared, setPrepared] = useState(false)
  const lock = useRef(false)
  const checked = useRef(false)

  const check = useCallback(async (silent = false) => {
    if (!api || lock.current) return
    lock.current = true
    checked.current = true
    setBusy('Проверяем обновления…')
    setMessage('')
    setPercent(undefined)
    setRelease(undefined)
    setDownload('')
    setPrepared(false)
    try {
      const result = await api.check()
      setRelease(result)
      if (!result.available) { setMessage(result.note || 'Установлена актуальная версия.'); return }
      if (!silent) setShow(true)
      if (result.ready && result.tag && localStorage.getItem(backgroundKey) !== 'off') {
        setBusy('Скачиваем в фоне…')
        setPercent(0)
        await api.prepare(result.tag)
        setPrepared(true)
      }
    } catch (e) { setMessage((e as Error).message) }
    finally { lock.current = false; setBusy(''); setPercent(undefined) }
  }, [api])

  useEffect(() => {
    if (!api) return
    void api.version().then(setVersion)
    const stop = api.onProgress(setPercent)
    const timer = setTimeout(() => {
      if (!checked.current && localStorage.getItem(key) !== 'off') void check(true)
    }, 5000)
    return () => { clearTimeout(timer); stop() }
  }, [api, check])

  async function install(manual = false) {
    if (!api || !release?.tag || lock.current) return
    lock.current = true
    setBusy(installingLabel)
    setMessage('')
    try { setDownload(await api.install(release.tag, manual)) }
    catch (e) { setMessage((e as Error).message) }
    finally { lock.current = false; setBusy(''); setPercent(undefined) }
  }
  function toggle() {
    localStorage.setItem(key, auto ? 'off' : 'on')
    setAuto(!auto)
  }
  function toggleBackground() {
    localStorage.setItem(backgroundKey, background ? 'off' : 'on')
    setBackground(!background)
  }
  return { version, release, message, download, prepared, percent, busy, show, setShow, check, install, auto, toggle, background, toggleBackground }
}
export type UpdateState = ReturnType<typeof useUpdates>

export function UpdateIndicator({ state }: { state: UpdateState }) {
  if (!state.release?.available) return null
  const label = (state.prepared ? 'Обновление готово ' : 'Доступно обновление ') + state.release.tag
  return <Button className="update-indicator" title={label} aria-label={label} onClick={() => state.setShow(true)}>
    {state.busy && state.percent !== undefined ? <span className="text-[11px] font-semibold">{state.percent}%</span> :
      state.prepared && state.release.restart ? <RotateCw size={17}/> : <ArrowDownToLine size={17}/>}
  </Button>
}

function Notes({ state }: { state: UpdateState }) {
  const { release, download, message, busy, prepared, percent } = state
  const size = release?.size ? ' · ' + Math.ceil(release.size / 1024 ** 2) + ' МБ' : ''
  return <>
    {release?.notes && <p className="hint whitespace-pre-wrap max-h-40 overflow-auto break-words select-text">{release.notes}</p>}
    <div role="status" className="hint">
      {busy ? percent === 100 ? 'Файл проверен. Подготовка к установке…' : busy :
        message || (download ? 'В «Загрузках» сохранён ' + download :
        release?.available && (!release.ready ? 'В релизе нет проверенного установщика для этой системы.' :
          prepared ? 'Обновление загружено и проверено' + size : 'Доступна версия ' + release.tag + size))}
      {busy && percent !== undefined && percent < 100 && <div className="flex items-center gap-2 mt-2">
        <progress aria-label="Загрузка обновления" className="h-1.5 flex-1 min-w-0 accent-[var(--accent-color)]" value={percent} max={100}/>{percent}%
      </div>}
    </div>
    {download && window.desktop?.platform === 'darwin' && <p className="hint select-text">
      Перетащите приложение в «Программы» и подтвердите замену. Если macOS блокирует запуск, сначала проверьте источник файла.
      Только для доверенной копии можно снять атрибуты вручную в Терминале <code className="block">xattr -cr "/Applications/Pagrysha Codex.app"</code>
    </p>}
  </>
}

export function UpdatePanel({ state }: { state: UpdateState }) {
  return <div className="connector-card">
    <h3>Обновления приложения {state.version && ' · v' + state.version}</h3>
    <div className="connector-enable gap-2 my-2">
      Проверять обновления при запуске
      <button className="settings-switch" role="switch" aria-label="Проверять обновления при запуске"
        aria-checked={state.auto} onClick={state.toggle}><span/></button>
    </div>
    <div className="connector-enable gap-2 my-2">
      Загружать в фоне
      <button className="settings-switch" role="switch" aria-label="Загружать в фоне"
        aria-checked={state.background} onClick={state.toggleBackground}><span/></button>
    </div>
    <p className="hint mb-3">Установка начнётся только после вашего подтверждения.</p>
    <div className="flex flex-wrap gap-2">
      <Button className="secondary compact-btn" disabled={!!state.busy} onClick={() => void state.check()}>
        <RefreshCw size={15}/>Проверить сейчас
      </Button>
      {state.release?.available && <Button className="primary compact-btn" onClick={() => state.setShow(true)}>
        {state.prepared && <Check size={15}/>}Обновить до {state.release.tag}
      </Button>}
    </div>
    <Notes state={state}/>
  </div>
}

export function UpdateDialog({ state, working, hasDraft }: { state: UpdateState; working: boolean; hasDraft: boolean }) {
  const installing = state.busy === installingLabel
  const close = () => { if (!installing) state.setShow(false) }
  const restart = state.release?.restart && !state.download
  const label = restart ? 'Перезапустить и обновить' : state.prepared ? 'Открыть установщик' : 'Скачать и открыть'
  return <Modal title={(state.prepared ? 'Готово к установке ' : 'Доступна версия ') + state.release?.tag} onClose={close}>
    <Notes state={state}/>
    {working ? <p className="hint">Дождитесь завершения активных задач перед обновлением.</p> :
      restart && hasDraft && <p className="hint">При перезапуске неотправленные сообщения и вложения будут сброшены.</p>}
    {restart && <Button className="hint underline" disabled={!!state.busy || working} onClick={() => void state.install(true)}>
      Открыть установщик вручную
    </Button>}
    <footer className="form-footer flex-wrap">
      <Button className="secondary" disabled={installing} onClick={close}>{state.download ? 'Закрыть' : 'Позже'}</Button>
      {!state.download && (state.release?.ready ?
        <Button className="primary" disabled={!!state.busy || working} onClick={() => void state.install()}>
          {restart ? <RotateCw size={16}/> : <Download size={16}/>}{label}
        </Button> :
        <Button className="primary" onClick={() => void window.desktop?.openExternal('https://github.com/eshkereshek/PG-CODEX/releases/latest')}>
          Открыть релиз
        </Button>)}
    </footer>
  </Modal>
}
