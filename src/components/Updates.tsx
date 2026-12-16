import { useEffect, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import type { Release } from '../bridge'
import { Button, Modal } from './UI'

const key = 'pagrysha.autoUpdate'
export function useUpdates() {
  const api = window.desktop?.updates
  const [auto, setAuto] = useState(() => localStorage.getItem(key) !== 'off')
  const [version, setVersion] = useState('')
  const [release, setRelease] = useState<Release>()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [show, setShow] = useState(false)
  const [download, setDownload] = useState('')
  useEffect(() => {
    if (!api) return
    void api.version().then(setVersion)
    const timer = setTimeout(() => {
      if (localStorage.getItem(key) !== 'off') void check()
    }, 5000)
    return () => clearTimeout(timer)
  }, [api])
  async function check() {
    if (!api || busy) return
    setBusy('Проверяем…')
    setMessage('')
    setDownload('')
    setRelease(undefined)
    try {
      const result = await api.check()
      setRelease(result)
      if (result.available) setShow(true)
      else setMessage(result.note || 'Установлена актуальная версия.')
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy('') }
  }
  async function install() {
    if (!api || !release?.tag || busy) return
    setBusy('Скачиваем и проверяем файл…')
    setMessage('')
    try { setDownload(await api.install(release.tag)) }
    catch (e) { setMessage((e as Error).message) }
    finally { setBusy('') }
  }
  function toggle() {
    localStorage.setItem(key, auto ? 'off' : 'on')
    setAuto(!auto)
  }
  return { version, release, message, download, busy, show, setShow, check, install, auto, toggle }
}
export type UpdateState = ReturnType<typeof useUpdates>

function Notes({ state }: { state: UpdateState }) {
  const { release, download, message, busy } = state
  return <>
    {release?.notes && <p className="hint whitespace-pre-wrap max-h-40 overflow-auto break-words select-text">{release.notes}</p>}
    <p role="status" className="hint">{busy || message || (download && 'В «Загрузках» сохранён ' + download)}</p>
    {download && window.desktop?.platform === 'darwin' && <p className="hint select-text">
      Перетащите приложение в «Программы» и подтвердите замену. Если macOS блокирует запуск, сначала проверьте источник файла.
      Только для доверенной копии можно снять атрибуты вручную в Терминале <code className="block">xattr -cr "/Applications/Pagrysha Codex.app"</code>
    </p>}
  </>
}

export function UpdatePanel({ state }: { state: UpdateState }) {
  return <div className="connector-card">
    <h3>Обновления приложения {state.version && '· v' + state.version}</h3>
    <div className="connector-enable gap-2 my-2">
      Проверять обновления при запуске
      <button className="settings-switch" role="switch" aria-label="Проверять обновления при запуске"
        aria-checked={state.auto} onClick={state.toggle}><span/></button>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button className="secondary compact-btn" disabled={!!state.busy} onClick={() => void state.check()}>
        <RefreshCw size={15}/>Проверить сейчас
      </Button>
      {state.release?.available && <Button className="primary compact-btn" onClick={() => state.setShow(true)}>
        Обновить до {state.release.tag}
      </Button>}
    </div>
    <Notes state={state}/>
  </div>
}

export function UpdateDialog({ state }: { state: UpdateState }) {
  const close = () => state.setShow(false)
  return <Modal title={'Доступна новая версия ' + state.release?.tag} onClose={close}>
    <Notes state={state}/>
    <footer className="form-footer">
      <Button className="secondary" onClick={close}>{state.download ? 'Закрыть' : 'Позже'}</Button>
      {!state.download && (state.release?.ready ?
        <Button className="primary" disabled={!!state.busy} onClick={() => void state.install()}>
          <Download size={16}/>Скачать и открыть
        </Button> :
        <Button className="primary" onClick={() => void window.desktop?.openExternal('https://github.com/eshkereshek/PG-CODEX/releases/latest')}>
          Открыть релиз
        </Button>)}
    </footer>
  </Modal>
}
