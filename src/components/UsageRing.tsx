import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import { motion } from 'framer-motion'
import type { Mode, Usage } from '../bridge'
import { Button, IconButton } from './UI'
import './usage.css'

function label(minutes: number | null, i: number) {
  if (minutes === 10080) return 'Неделя'
  if (minutes === 300) return '5 часов'
  if (!minutes) return i ? 'Дополнительный лимит' : 'Основной лимит'
  return minutes % 60 ? minutes + ' мин' : minutes / 60 + ' ч'
}

function date(timestamp: number) {
  const d = new Date(timestamp)
  const today = d.toDateString() === new Date().toDateString()
  return d.toLocaleString('ru-RU', {
    day: today ? undefined : 'numeric', month: today ? undefined : 'short', hour: '2-digit', minute: '2-digit',
  })
}

function Ring({ windows }: Pick<Usage, 'windows'>) {
  const count = windows.length || 2
  const arc = 100 / count - 5
  return <svg viewBox="0 0 32 32" width={28} height={28} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => {
      const remaining = windows[i]?.remaining
      return <g key={i} transform={`rotate(${-81 + i * (360 / count)} 16 16)`} fill="none" strokeWidth="2.2" strokeLinecap="round">
        <circle cx="16" cy="16" r="12" pathLength="100" stroke="var(--edge)" strokeDasharray={arc + ' 100'}/>
        {!!remaining && <circle cx="16" cy="16" r="12" pathLength="100" stroke={remaining <= 10 ? 'var(--error)' : 'currentColor'}
          strokeDasharray={arc * remaining / 100 + ' 100'} style={{ transition: 'stroke-dasharray .45s' }}/>}
      </g>
    })}
    <rect x="12" y="12" width="8" height="8" rx="1.6" transform="rotate(45 16 16)" fill="currentColor" opacity=".46"/>
  </svg>
}

export function UsageRing({ mode, working }: { mode: Mode; working: boolean }) {
  const [usage, setUsage] = useState<Usage>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const last = useRef(0)
  const generation = useRef(0)
  const enabled = mode === 'codex' && !!window.desktop?.codex.usage
  const refresh = useCallback(async (maxAge = 60000) => {
    if (!enabled || document.hidden || Date.now() - last.current < maxAge) return
    const id = ++generation.current
    last.current = Date.now()
    setLoading(true)
    try {
      const data = await window.desktop!.codex.usage()
      if (id === generation.current) { setUsage(data); setError('') }
    } catch (e) {
      if (id === generation.current) setError((e as Error).message)
    } finally { if (id === generation.current) setLoading(false) }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    const update = () => { void refresh() }
    const timer = setInterval(update, 5 * 60000)
    const start = setTimeout(update, 400)
    window.addEventListener('focus', update)
    return () => {
      generation.current++
      clearInterval(timer)
      clearTimeout(start)
      window.removeEventListener('focus', update)
      last.current = 0
      setUsage(undefined)
      setError('')
      setLoading(false)
    }
  }, [refresh, enabled])
  const wasWorking = useRef(working)
  useEffect(() => {
    const finished = wasWorking.current && !working
    wasWorking.current = working
    if (!finished) return
    const timer = setTimeout(() => { void refresh(0) }, 1400)
    return () => clearTimeout(timer)
  }, [working, refresh])
  useEffect(() => {
    if (!open) return
    void refresh(15000)
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open, refresh])

  const windows = usage?.windows || []
  const summary = windows.map((w, i) => label(w.minutes, i) + ' · ' + w.remaining + '%').join(' / ')
  const plan = usage?.plan?.split('_').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ')
  const api = mode === 'api'
  return <div ref={root} className="usage">
    <Button className="usage-button" aria-label="Лимиты Codex" aria-expanded={open} aria-controls={open ? 'usage-panel' : undefined}
      title={summary ? 'Осталось ' + summary : 'Лимиты Codex'} onClick={() => setOpen(!open)}>
      <Ring windows={windows}/>
    </Button>
    {open && <motion.div id="usage-panel" className="usage-panel" role="region" aria-label="Использование плана"
      initial={{ y: 5, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: .14 }}>
      <header><span>{api ? 'OpenAI API' : mode === 'demo' ? 'Демо-режим' : 'План ChatGPT'} {plan && <strong>{plan}</strong>}</span>
        {enabled && <IconButton title="Обновить лимиты" disabled={loading} onClick={() => void refresh(0)}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''}/>
        </IconButton>}
      </header>
      <div aria-live="polite">
        {windows.map((w, i) => <div key={i} className="usage-row">
          <div>{label(w.minutes, i)}<b className={w.remaining <= 10 ? 'text-[var(--error)]' : ''}>{w.remaining}% осталось</b></div>
          {w.resetsAt && <small>Сброс {date(w.resetsAt)}</small>}
        </div>)}
        {usage && <div className="usage-row"><div>Кредиты<b>{usage.unlimited ? 'Без лимита' : usage.balance?.toLocaleString('ru-RU') ?? '—'}</b></div></div>}
        {!enabled ? <p>{api ? 'Расходы по ключу учитываются отдельно от плана ChatGPT.' :
          mode === 'demo' ? 'Демо-режим не расходует лимиты. Выберите Codex CLI в настройках для просмотра остатков.' : 'Лимиты доступны в приложении для компьютера.'}</p> :
          error ? <p>{error} {usage && 'Данные на ' + date(usage.checkedAt)}</p> :
          !windows.length && <p>{loading || !usage ? 'Запрашиваем лимиты…' : 'Codex не передал данные о лимитах.'}</p>}
      </div>
      {mode !== 'demo' && window.desktop && <Button className="usage-link" onClick={() => {
        void window.desktop?.openExternal(api ? 'https://platform.openai.com/usage' : 'https://chatgpt.com/settings/usage')
          .catch(() => setError('Не удалось открыть браузер.'))
      }}>Управлять использованием <ArrowUpRight size={15}/></Button>}
    </motion.div>}
  </div>
}
