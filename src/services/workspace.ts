import { useEffect, useRef, useState } from 'react'
import { defaultAgents, isDefault, type Agent, type AgentStatus } from '../config/agents'
import type { Mode } from '../bridge'
import {
  actionPrompts, messageFrom, openingIvan, openingPetya, providers,
  type Action, type Attachment, type Message,
} from './agentProvider'

export const team = 'team'
const key = 'pagrysha.workspace.v1'

type Workspace = {
  agents: Agent[]
  chats: Record<string, Message[]>
  current: string
  otherChats: Record<string, Message[]>
  mode: Mode
}
type Working = { agent: string; status: AgentStatus; steps?: string[] }
type SendOptions = { chat?: string; text?: string; files?: Attachment[]; action?: Action; to?: string; source?: Message }
const empty: Message[] = []

function initial(): Workspace {
  const now = Date.now()
  const demo = {
      team: [
        { id: crypto.randomUUID(), at: now - 120000, text: 'Команда, какие идеи для Reels по курсу «Будь здоровым»?' },
        messageFrom(defaultAgents[0], openingIvan, '0.8', now - 60000),
        messageFrom(defaultAgents[1], openingPetya, '1.2', now),
      ],
  }
  return {
    agents: defaultAgents, current: team,
    mode: window.desktop ? 'codex' : 'demo',
    chats: window.desktop ? {} : demo,
    otherChats: window.desktop ? demo : {},
  }
}

// Versions 1.0–1.2 stored full copies of the four presets. FNV-1a fingerprints
// distinguish their unchanged prompts from edits without bundling the old texts.
const previousPresets: Record<string, { role: string; prompt: number }> = {
  ivan: { role: 'ИИ-Новостник и тренды', prompt: 0x13d137e9 },
  petya: { role: 'ИИ-Продюсер', prompt: 0x81d718d1 },
  vasya: { role: 'Личный ассистент', prompt: 0x0adf2da3 },
  igor: { role: 'ИИ-Бухгалтер', prompt: 0x1a1055f1 },
}

function fingerprint(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return hash >>> 0
}

function migrateTeam(data: Workspace) {
  const formerId = 'irina'
  if (!data.agents.some(agent => agent.id === formerId)) return
  data.agents = data.agents.map(agent => {
    const id = agent.id === formerId ? 'igor' : agent.id
    const preset = defaultAgents.find(item => item.id === id)
    if (!preset) return agent
    const previous = previousPresets[id]
    const rename = id === 'igor' && fingerprint(agent.name) === 0xd254b73a
    const name = rename ? preset.name : agent.name
    const customPrompt = rename ? agent.prompt.replaceAll(agent.name, name) : agent.prompt
    const avatar = agent.avatar
    const originalPortrait = id === 'igor' && avatar.shape === 'heart' && avatar.color === 'violet' &&
      avatar.eyes === 'round' && !avatar.bow && !avatar.beret && !avatar.photo && !avatar.headwear && !avatar.expression
    return {
      ...agent, id, name,
      role: agent.role === previous.role ? preset.role : agent.role,
      prompt: fingerprint(agent.prompt) === previous.prompt ? preset.prompt : customPrompt,
      avatar: originalPortrait ? preset.avatar : avatar,
    }
  })

  if (data.current === formerId) data.current = 'igor'
  const accountant = data.agents.find(agent => agent.id === 'igor')!
  const { id, name, role, avatar } = accountant
  for (const chats of [data.chats, data.otherChats]) {
    if (chats[formerId]) {
      chats.igor = [...(chats.igor || []), ...chats[formerId]].sort((a, b) => a.at - b.at)
      delete chats[formerId]
    }
    // Rewrite sender metadata even in team conversations. Leave message bodies intact.
    for (const messages of Object.values(chats)) {
      for (const message of messages) {
        if (message.speaker?.id === formerId) message.speaker = { id, name, role, avatar: { ...avatar, photo: undefined } }
      }
    }
  }
}

function load() {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const data: Workspace = JSON.parse(raw)
      data.otherChats ??= {}
      migrateTeam(data)
      // Bring the previous default prompts up to date without replacing personal edits.
      for (const agent of data.agents) {
        const preset = defaultAgents.find(item => item.id === agent.id)
        if (preset && ['petya', 'vasya', 'igor'].includes(agent.id) &&
          agent.prompt === preset.prompt.split('\n\n').slice(1).join('\n\n')) agent.prompt = preset.prompt
      }
      if (defaultAgents.every(a => data.agents.some(b => a.id === b.id)) &&
          data.agents.every(a => a.name && a.avatar?.shape && a.avatar.color && a.prompt && a.role) &&
          Object.values(data.chats).every(messages => Array.isArray(messages) && messages.every(m => typeof m.text === 'string'))) {
        if (!data.agents.some(a => a.id === data.current)) data.current = team
        if (!['demo', 'api', 'codex'].includes(data.mode)) {
          // All conversations from v1.0 belong to the simulator.
          data.mode = window.desktop ? 'codex' : 'demo'
          data.otherChats = window.desktop ? data.chats : {}
          if (window.desktop) data.chats = {}
        }
        return data
      }
    }
  } catch { /* Start with a usable workspace if this storage format cannot be read. */ }
  return initial()
}

export function useWorkspace() {
  const [data, set] = useState(load)
  const [working, setWorking] = useState<Record<string, Working>>({})
  const [unread, setUnread] = useState<Set<string>>(new Set())
  const [storageError, setStorageError] = useState(false)
  const [error, setError] = useState('')
  const runs = useRef(new Map<string, AbortController>())
  const active = useRef(data.current)
  const { current, agents, chats } = data
  const messages = chats[current] || empty
  const selected = agents.find(a => a.id === current)

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(data))
      setStorageError(false)
    } catch { setStorageError(true) }
  }, [data])

  useEffect(() => {
    const map = runs.current
    return () => map.forEach(controller => controller.abort())
  }, [])

  function select(chat: string) {
    active.current = chat
    set(d => ({ ...d, current: chat }))
    setUnread(previous => {
      const next = new Set(previous)
      next.delete(chat)
      return next
    })
  }

  function update(chat: string, fn: (list: Message[]) => Message[]) {
    set(d => ({ ...d, chats: { ...d.chats, [chat]: fn(d.chats[chat] || []) } }))
  }
  function stop(chat = current) {
    runs.current.get(chat)?.abort()
    runs.current.delete(chat)
    setWorking(w => {
      const next = { ...w }
      delete next[chat]
      return next
    })
  }

  function send({ chat = current, text, files, action, to, source }: SendOptions) {
    if (runs.current.has(chat)) return false
    const participants = chat === team && !to ? agents : agents.filter(a => a.id === (to || chat))
    if (!participants.length) return false
    const input: Message = {
      id: crypto.randomUUID(), at: Date.now(), text: text?.trim() || (action ? actionPrompts[action] : ''),
      files: files?.map(({ name, size }) => ({ name, size })),
    }
    if (!input.text && !input.files?.length) return false
    update(chat, list => [...list, input])
    const controller = new AbortController()
    runs.current.set(chat, controller)
    const request = {
      input: { ...input, files }, action, history: [...chats[chat] || [], ...(source ? [source] : [])], participants,
      team: chat === team && !to,
    }
    void providers[data.mode].run(request, event => {
      if (controller.signal.aborted) return
      if (event.type === 'status') setWorking(w => ({ ...w, [chat]: event }))
      else if (event.type === 'trace') {
        setWorking(w => !w[chat] ? w : ({
          ...w, [chat]: { ...w[chat], agent: event.agentId ?? w[chat].agent,
            steps: [...w[chat].steps || [], `${(event.elapsed / 1000).toFixed(1)} с · ${event.step}`] },
        }))
      } else {
        update(chat, list => [...list, event.message])
        if (active.current !== chat) setUnread(u => new Set(u).add(chat))
      }
    }, controller.signal).catch((error: unknown) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Не удалось получить ответ. Повторите запрос.')
    }).finally(() => {
      if (runs.current.get(chat) === controller) stop(chat)
    })
    return true
  }

  function saveAgent(agent: Agent) {
    const exists = agents.some(a => a.id === agent.id)
    set(d => ({
      ...d, agents: exists ? d.agents.map(a => a.id === agent.id ? agent : a) : [...d.agents, agent],
    }))
    if (!exists) select(agent.id)
  }

  function deleteAgent(id: string) {
    if (isDefault(id)) return
    stop(id)
    stop(team)
    if (id === current) select(team)
    set(d => {
      const next = { ...d.chats }
      delete next[id]
      const otherChats = { ...d.otherChats }
      delete otherChats[id]
      return { ...d, agents: d.agents.filter(a => a.id !== id), chats: next, otherChats }
    })
  }

  function statusOf(id: string): AgentStatus {
    const live = Object.values(working).filter(w => w.agent === id)
    return live.some(w => w.status === 'speaking') ? 'speaking' : live[0]?.status || 'online'
  }

  function setMode(mode: Mode) {
    if (mode === data.mode) return
    runs.current.forEach((_, chat) => stop(chat))
    setUnread(new Set())
    setError('')
    set(d => (d.mode === 'demo') === (mode === 'demo') ? { ...d, mode } :
      { ...d, mode, chats: d.otherChats, otherChats: d.chats })
  }

  function reset() {
    runs.current.forEach((_, chat) => stop(chat))
    active.current = team
    setUnread(new Set())
    setError('')
    set(initial())
  }

  return {
    selected, agents, current, messages, select, statusOf, working, unread, send, stop,
    saveAgent, deleteAgent, error, setError, storageError, reset, mode: data.mode, setMode,
    clear: () => { stop(); update(current, () => []) },
    toggleTask: (id: string, i: number) => update(current, list => list.map(m => m.id !== id ? m : {
      ...m, tasks: m.tasks?.map((t, j) => i === j ? { ...t, done: !t.done } : t),
    })),
  }
}
export type Store = ReturnType<typeof useWorkspace>
