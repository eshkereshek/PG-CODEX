import { useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'
import { ChevronDown, Copy, Download, Upload } from 'lucide-react'
import {
  appearance, contrast, fonts, initial, ink, isHex, modes, parseTheme, scheme,
  subscribe, themes, updateAppearance, type Appearance, type Palette,
} from '../services/appearance'
import { Button, IconButton, Modal } from './UI'
import '../appearance.css'

const accents: Record<string, string> = {
  Золотой: '#F2C94C', Терракота: '#CC7D5E', Синий: '#4879EB', Зелёный: '#22A577',
  Фиолетовый: '#A476F7', Розовый: '#F575AB',
}
const keys = <T extends object>(obj: T) => Object.keys(obj) as (keyof T)[]
function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return <div className="style-row">
    <div><h4>{title}</h4><p>{hint}</p></div>
    <div className="style-controls">{children}</div>
  </div>
}
function Select<T extends string>({ label, value, options, onChange, children }: {
  label: string; value: T; options: T[]; onChange: (choice: T) => void; children?: ReactNode
}) {
  return <div className="style-select">
    {children}
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)}>
      {options.map(o => <option key={o}>{o}</option>)}
    </select>
    <ChevronDown size={14}/>
  </div>
}

function Color({ title, value, onChange, picker }: {
  title: string; value: string; onChange: (value: string) => void; picker?: Ref<HTMLInputElement>
}) {
  const [draft, setDraft] = useState<string>()
  return <div className="style-color">
    <label style={{ backgroundColor: value }} title={title}>
      <input type="color" ref={picker} aria-label={title} value={value} onChange={e => onChange(e.target.value.toUpperCase())}/>
    </label>
    <input aria-label={title + ' HEX'} spellCheck={false} value={draft ?? value} maxLength={7}
      onFocus={e => e.target.select()} onBlur={() => setDraft(undefined)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onChange={e => {
        const input = e.target.value.toUpperCase()
        const hex = input.startsWith('#') ? input : '#' + input
        setDraft(input)
        if (isHex(hex)) onChange(hex)
      }}/>
  </div>
}

function ThemeImport({ close, apply }: { close: () => void; apply: (next: Appearance) => void }) {
  const [json, setJson] = useState('')
  const [error, setError] = useState('')
  function load(text: string) {
    try { apply(parseTheme(text)); close() }
    catch { setError('Проверьте формат темы Pagrysha, цвета и контраст текста.') }
  }
  return <Modal title="Импорт темы" onClose={close}>
    <label>Вставьте настройки темы или откройте файл JSON
      <textarea value={json} onChange={e => { setJson(e.target.value); setError('') }} maxLength={16384} placeholder='{ "theme": "Absolutely", … }'/>
    </label>
    {error && <p role="alert" className="settings-error">{error}</p>}
    <footer className="form-footer">
      <label className="secondary theme-file">Открыть файл
        <input type="file" accept=".json,application/json" onChange={async e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (file.size > 16384) return setError('Размер файла должен быть до 16 КБ.')
          try { load(await file.text()) } catch { setError('Не удалось открыть этот файл.') }
        }}/>
      </label>
      <Button className="primary" disabled={!json.trim()} onClick={() => load(json)}>Применить</Button>
    </footer>
  </Modal>
}

export function AppearancePanel() {
  const prefs = useSyncExternalStore(subscribe, appearance)
  const accentPicker = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const active = scheme(prefs.mode)
  const palette = prefs[active]
  function save(next: Appearance, message = '') {
    try { updateAppearance(next); setNotice(message) }
    catch { setNotice('Не удалось сохранить тему. Проверьте свободное место.') }
  }
  function change(key: keyof Palette, value: string) {
    const next = { ...palette, [key]: value }
    let message = ''
    if (contrast(next.bg, next.fg) < 3) {
      if (key === 'fg') return setNotice('Цвет текста сливается с фоном. Выберите более контрастный оттенок.')
      next.fg = ink(next.bg)
      message = 'Цвет текста изменён, чтобы сохранить контраст.'
    }
    save({ ...prefs, [active]: next }, message)
  }
  function preset(theme: Appearance['theme']) {
    const next = themes[theme]
    save({ theme, ...next, mode: prefs.mode === 'system' ? 'system' : next.mode })
  }
  const json = JSON.stringify(prefs, null, 2)
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    link.download = 'Pagrysha-' + prefs.theme.replaceAll(' ', '-') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  async function copy() {
    try { await navigator.clipboard.writeText(json); setNotice('Тема скопирована') }
    catch { setNotice('Нет доступа к буферу обмена. Скачайте тему в файл.') }
  }
  return <section className="appearance">
    <p>Выберите цвета и шрифты для оформления приложения</p>
    <h3>Визуальный стиль</h3>
    <Row title="Цветовой режим" hint="Выберите светлую или тёмную тему либо используйте настройки системы">
      <div className="style-modes">
        {keys(modes).map(mode => <Button key={mode} title={modes[mode]} aria-label={modes[mode]} data-mode={mode}
          aria-pressed={mode === prefs.mode} onClick={() => save({ ...prefs, mode })}>
          <span className="mode-mini"><i/><i/><i/><i/><i/></span>
        </Button>)}
      </div>
    </Row>
    <Row title="Тема" hint="Выберите готовую тему, затем настройте её цвета и шрифты">
      <div className="theme-actions">
        <IconButton title="Импортировать тему" onClick={() => setImporting(true)}><Upload size={15}/></IconButton>
        <IconButton title="Скачать тему" onClick={download}><Download size={15}/></IconButton>
        <IconButton title="Скопировать тему" onClick={copy}><Copy size={15}/></IconButton>
      </div>
      <Select label="Тема" options={keys(themes)} value={prefs.theme} onChange={preset}><span>Aa</span></Select>
    </Row>
    <Row title="Акцентный цвет" hint="Выберите цвет для выделения и выбранных элементов управления">
      <Select label="Палитра акцента" value={Object.keys(accents).find(k => accents[k] === palette.accent) ?? 'Свой цвет'}
        options={['Свой цвет', ...Object.keys(accents)]} onChange={key => {
          if (accents[key]) change('accent', accents[key])
          else accentPicker.current?.click()
        }}/>
      <Color title="Акцентный цвет" picker={accentPicker} value={palette.accent} onChange={value => change('accent', value)}/>
    </Row>
    <Row title="Фон" hint="Задайте цвет фона для контента приложения">
      <Color title="Фон" value={palette.bg} onChange={value => change('bg', value)}/>
    </Row>
    <Row title="Цвет переднего плана" hint="Выберите основной цвет текста">
      <Color title="Цвет переднего плана" value={palette.fg} onChange={value => change('fg', value)}/>
    </Row>
    <Row title="Шрифт" hint="Задайте шрифт для меню и элементов управления">
      <Select label="Шрифт" options={keys(fonts)} value={prefs.font} onChange={font => save({ ...prefs, font })}/>
    </Row>
    <div className="appearance-footer">
      <span role="status">{notice}</span>
      <Button onClick={() => save(initial)}>Сбросить оформление</Button>
    </div>
    {importing && <ThemeImport close={() => setImporting(false)} apply={value => save(value, 'Тема импортирована')}/>}
  </section>
}
