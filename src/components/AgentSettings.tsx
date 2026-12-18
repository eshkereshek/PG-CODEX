import { useEffect, useState } from 'react'
import { Brain, Check, ChevronDown, FolderOpen, Gauge, Lightbulb, LoaderCircle, Orbit, RotateCcw, Sparkles, Telescope, Zap } from 'lucide-react'
import type { AgentPreferences, CodexModel, Effort, ImageModel } from '../bridge'
import { Button, IconButton } from './UI'

const presets = [
  { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra (Рекомендуемая: контент, монтаж, сложные задачи)' },
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (Быстрая: черновики, подготовка запросов, роутинг)' },
  ...['gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-luna']
    .map(id => ({ id, label: id })),
]
const levels = [
  ['none', 'Без рассуждений', Zap], ['minimal', 'Минимальный', Gauge],
  ['low', 'Быстро и экономно', Zap], ['medium', 'Баланс', Gauge], ['high', 'Высокий', Brain],
  ['xhigh', 'Очень высокий', Sparkles], ['max', 'Максимальный', Telescope], ['ultra', 'Ультра', Sparkles], ['persistent', 'Автономный режим', Orbit],
] as const

export function AgentSettings({ onClose }: { onClose: () => void }) {
  const [models, setModels] = useState<CodexModel[]>([])
  const efforts = (id: string) => models.find(m => m.id === id)?.efforts || []
  const api = window.desktop!.preferences
  const [values, setValues] = useState<AgentPreferences>()
  const [ffmpeg, setFFmpeg] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [custom, setCustom] = useState<string>()

  async function save(change: () => Promise<AgentPreferences>) {
    setError('')
    setBusy(true)
    try { setValues(await change()); return true }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    void window.desktop?.media?.ffmpeg().then(setFFmpeg).catch(() => setFFmpeg(false))
    void save(async () => {
      const [current, rows] = await Promise.all([api.read(), window.desktop!.codex.models().catch(() => [])])
      const catalog = rows.length ? rows : presets.map(m => ({ ...m, efforts: [] }))
      setModels(catalog)
      if (!catalog.some(m => m.id === current.model)) setCustom(current.model)
      return current
    })
  }, [api])

  async function modelChange(model: string, effort: Effort) {
    const supported = efforts(model)
    if (supported.length && !supported.includes(effort)) effort = supported.includes('medium') ? 'medium' : supported[0]
    if (model === 'gpt-6.2-sol' && effort === 'persistent') effort = 'medium'
    if (await save(() => api.setModel(model, effort))) {
      setCustom(models.some(m => m.id === model) ? undefined : model)
      return true
    }
  }

  return <form id="agent-settings" className="settings-stack agent-settings" onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    if (!values || custom === undefined || custom.trim() === values.model || await modelChange(custom.trim(), values.effort)) onClose()
  }}>
    {error && <p role="alert" className="settings-error">{error}</p>}
    {!values && busy && <LoaderCircle size={20} className="animate-spin mx-auto"/>}
    {values && <>
      <div>
        <h3 className="section-heading">Рабочая папка агентов</h3>
        <div className="folder-choice">
          <div className="provider-mark"><FolderOpen size={19}/></div>
          <div className="min-w-0 flex-1">
            <b>{values.cwd === values.defaultFolder ? 'Папка приложения' : 'Выбранная папка'}</b>
            <p title={values.cwd}>{values.cwd}</p>
          </div>
          {values.cwd !== values.defaultFolder && <IconButton title="Вернуть папку приложения"
            onClick={() => void save(api.resetFolder)} disabled={busy}><RotateCcw size={16}/></IconButton>}
          <Button className="secondary compact-btn" onClick={() => void save(api.chooseFolder)}
            disabled={busy}>Выбрать папку</Button>
        </div>
        <p className="hint">Codex и Filesystem работают в этой папке. В AGENTS.md сохраняются правила и активные навыки.</p>
        <p className="hint">При монтаже Astra видит имена и параметры медиа из подпапок проекта. Результаты сохраняются в output/videos и output/images.</p>
        {ffmpeg !== undefined && <p className="hint select-text">{ffmpeg ? 'FFmpeg готов к монтажу' :
          'FFmpeg не найден. Установите его командой ' + (window.desktop!.platform === 'win32' ? 'winget install Gyan.FFmpeg' : 'brew install ffmpeg') + ' и перезапустите приложение.'}</p>}
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3>Показывать Astra кадры исходников</h3>
          <p className="hint !mt-1">Для подбора по содержанию отправлять модели уменьшенные кадры до шести исходников. При ручном выборе только из отмеченных файлов.</p>
        </div>
        <button type="button" className="settings-switch" role="switch" aria-label="Показывать Astra кадры исходников"
          disabled={busy} aria-checked={values.shareFrames} onClick={() => void save(() => api.setFrames(!values.shareFrames))}><span/></button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3>Живой поиск в интернете</h3>
          <p className="hint !mt-1">Встроенный поиск Codex и подключённые поисковые MCP.</p>
        </div>
        <button type="button" className="settings-switch" role="switch" aria-label="Живой поиск в интернете"
          disabled={busy} aria-checked={values.liveSearch} onClick={() => void save(() => api.setSearch(!values.liveSearch))}><span/></button>
      </div>
      <div>
        <h3 className="section-heading">Модель и скорость</h3>
        <div className="relative">
          <select aria-label="Модель Codex" value={custom === undefined ? values.model : 'custom'} disabled={busy}
            onChange={e => {
              const model = e.target.value
              if (model === 'custom') setCustom('')
              else void modelChange(model, values.effort)
            }}>
            {models.map(m => <option value={m.id} key={m.id}>{m.label}</option>)}
            <option value="custom">Своя модель</option>
          </select>
          <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted"/>
        </div>
        {custom !== undefined && <div className="secret-entry">
          <input aria-label="Имя модели" placeholder="Имя модели в Codex CLI" value={custom} required
            maxLength={100} spellCheck={false} onChange={e => setCustom(e.target.value)}/>
          <Button className="secondary compact-btn" disabled={busy || !custom.trim() || values.model === custom.trim()}
            onClick={() => void modelChange(custom.trim(), values.effort)}><Check size={15}/>Применить</Button>
        </div>}
        <div className="mode-selector effort" role="group" aria-label="Уровень рассуждений">
          {levels.filter(([level]) => efforts(values.model).length ? efforts(values.model).includes(level)
            : !['ultra', 'none', 'minimal'].includes(level)).map(([effort, label, Icon]) => <Button key={effort} aria-pressed={values.effort === effort}
            disabled={busy || (!efforts(values.model).length && custom === undefined && values.model !== 'gpt-6.3-astra' && effort === 'persistent')}
            title={label}
            onClick={() => void save(() => api.setModel(values.model, effort))}>
            <Icon size={16}/><span>{label}<small>{effort}</small></span>
          </Button>)}
        </div>
        <p className="hint model-tip"><Lightbulb size={16}/>Для монтажа автоматически включается GPT-6.3 Astra High. Выбранная здесь модель остаётся для остальных задач.</p>
      </div>
      <div>
        <h3 className="section-heading">Генерация изображений</h3>
        <p className="hint mb-3">В режиме Codex CLI генерация расходует лимиты ChatGPT. Можно прикрепить изображение как образец. При недоступности генератора или в деморежиме используется локальный шаблон.</p>
        <p className="mb-2 text-sm font-medium">Модель для OpenAI API</p>
        <div className="relative">
          <select aria-label="Модель изображений" value={values.imageModel} disabled={busy}
            onChange={event => {
              const model = event.target.value as ImageModel
              void save(() => api.setImageModel(model))
            }}>
            <option value="gpt-image-2.6-flare">GPT Image 2.6 Flare</option>
            <option value="gpt-image-2.6-sunburst">GPT Image 2.6 Sunburst</option>
          </select>
          <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted"/>
        </div>
        <p className="hint">Выбор применяется только в режиме API. Генерация по ключу оплачивается отдельно.</p>
      </div>
    </>}
  </form>
}
