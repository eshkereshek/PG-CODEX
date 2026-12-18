import type { Agent, AgentStatus } from '../config/agents'
import type { Attachment, ChatPayload, MediaRef, Mode } from '../bridge'
import { fallbackAgent, mentioned } from './routing'
import briefingSections from '../../electron/briefing.json'

export type { Attachment }
export type Action = 'trends' | 'script' | 'plan' | 'budget' | 'hooks' | 'more' | 'brief' | 'intro'
export type Speaker = Pick<Agent, 'id' | 'name' | 'role' | 'avatar'>
export type Reply = {
  media?: MediaRef[]
  videoMode?: boolean
  text: string
  trace: string[]
  actions: Action[]
  document?: boolean
  tasks?: { text: string; done: boolean }[]
}
export interface Message {
  media?: MediaRef[]
  videoMode?: boolean
  id: string
  at: number
  text: string
  files?: Attachment[]
  speaker?: Speaker
  trace?: string[]
  elapsed?: string
  actions?: Action[]
  document?: boolean
  tasks?: Reply['tasks']
}

export function messageFrom(agent: Agent, reply: Reply, seconds: string, at = Date.now()): Message {
  const { id, name, role, avatar } = agent
  // The full portrait lives on the agent once. Old messages keep the small SVG fallback.
  return { ...reply, id: crypto.randomUUID(), at, speaker: { id, name, role, avatar: { ...avatar, photo: undefined } }, elapsed: seconds }
}

interface Request {
  input: Message
  history: Message[]
  participants: Agent[]
  action?: Action
  team: boolean
}

type Event =
  | { type: 'status'; agent: string; status: AgentStatus }
  | { type: 'trace'; step: string; elapsed: number; agentId?: string }
  | { type: 'message'; message: Message }

export interface IAgentProvider {
  run(request: Request, emit: (event: Event) => void, signal: AbortSignal): Promise<void>
}

export const actionLabels = {
  trends: 'Показать тренды', script: 'Написать сценарий', plan: 'Составить план',
  budget: 'Рассчитать бюджет', hooks: 'Ещё хуки', more: 'Подробнее', brief: 'Утренний брифинг', intro: 'Что ты умеешь?',
} satisfies Record<Action, string>

export const actionPrompts: Record<Action, string> = {
  trends: 'Покажи три тренда для Reels.',
  script: 'Подготовь сценарий Reels для курса.',
  plan: 'Составь план на сегодня.',
  budget: 'Как рассчитать бюджет на запуск?',
  hooks: 'Предложи ещё три хука для этого ролика.',
  more: 'Расскажи подробнее, с чего начать.',
  brief: 'Доброе утро! Соберите брифинг на сегодня.',
  intro: 'Что ты умеешь?',
}

const research = ['Выбрана тема из демо-подборки wellness', 'Подготовлен хук для короткого видео']
const production = ['Выделена главная мысль ролика', 'Собраны реплики для двух половин экрана', 'Добавлен призыв к действию']
const planning = ['Собраны задачи команды', 'Распределены блоки времени с перерывами']
const finance = ['Выделены статьи расходов', 'Подготовлен список данных для расчёта']

export const openingIvan: Reply = {
  text: 'Сейчас в тренде **утренние привычки**. Предлагаю снять Reels о том, почему мы просыпаемся уставшими. Петя, подхватишь?',
  trace: research,
  actions: ['trends'],
}
export const openingPetya: Reply = {
  text: 'Подхватил! Собрал сценарий в формате **сплит-скрин**. Покажем два варианта одного утра и пригласим зрителей на курс.',
  trace: production,
  actions: ['hooks', 'plan'],
  document: true,
}

const plans = (travel: boolean): Reply => ({
  text: travel ? '**Мальдивы**. Начнём с трёх шагов, чтобы выбрать даты и оценить расходы.' :
    'Предлагаю такой **план на сегодня**. Отмечайте готовые задачи прямо здесь.',
  trace: planning, actions: ['budget'],
  tasks: (travel
    ? ['Сверить даты со школьным расписанием', 'Сравнить перелёты и трансфер до отеля', 'Согласовать бюджет на двоих и резерв']
    : ['10:00  Утвердить хук и реплики', '11:30  Снять обе сцены для Reels', '15:00  Забрать ребёнка из школы', '17:00  Проверить монтаж и подпись']
  ).map(text => ({ text, done: false })),
})
const trends: Reply = {
  text: '**Три идеи для Reels** из демо-подборки\n\n1. Утро без телефона — что меняется за неделю?\n2. Вечерние ритуалы — как выключиться после работы?\n3. Прогулка вместо скроллинга — дневник эксперимента.\n\nДля первого ролика я бы выбрал контраст двух утренних привычек.',
  trace: research, actions: ['script'],
}
const hooks: Reply = {
  text: '**Три варианта для первых секунд**\n\n1. «Спали восемь часов, а утро опять началось с усталости?»\n2. «Что вы делаете раньше — открываете шторы или ленту?»\n3. «Один будильник, два разных утра. Узнаёте своё?»',
  trace: production, actions: ['script'],
}
const budget: Reply = {
  text: 'Для расчёта нужны **цена курса, число продаж и лимит на рекламу**. Пришлите их или приложите таблицу.\n\nОстаток = выручка − реклама − производство − прочие расходы. Накопления на отпуск вынесем отдельно.',
  trace: finance, actions: ['plan'],
}

function excerpt(value: string, limit = 80) {
  const line = value.replace(/[\n\r*_#`<>\[\]]+/g, ' ').replace(/\s+/g, ' ').trim()
  return line.length > limit ? line.slice(0, limit).trim() + '…' : line
}

function compose(agent: Agent, request: Request, index: number): Reply {
  const { input, action, participants, history } = request
  const text = input.text.toLowerCase()
  const next = participants[index+1]
  const previous = participants[index-1]
  const handoff = next ? ` ${next.name}, передаю тебе.` : ''
  const travel = /мальдив|путешеств|поездк|отпуск/.test(text)
  const topic = excerpt(input.text || input.files?.[0]?.name || 'задача')
  if (action === 'brief') {
    const section = briefingSections.find(item => item.id === agent.id)
    return {
      text: section ? '### ' + (index + 1) + '. ' + section.title + '\n\n' + section.demo :
        'Моя роль — ' + agent.role + '. Для утренней сводки жду материалы по моей части.',
      trace: ['Демонстрационные данные'], actions: [],
    }
  }
  if ((!request.team || index === 0) && input.files?.length) {
    const file = input.files[0]
    const preview = file.text ? `Начало файла — «${excerpt(file.text, 110)}».` : 'В деморежиме доступно только описание этого файла.'
    return {
      text: `Вижу **${excerpt(file.name)}**. ${preview}${handoff || ' Что выделить в первую очередь?'}`,
      trace: ['Получены сведения о вложении', file.text ? 'Прочитан фрагмент текста' : 'Проверен формат файла'],
      actions: ['plan'],
    }
  }
  if (action === 'intro' || /кто ты|что ты умеешь|твоя роль|что умеешь/.test(text)) {
    const own = agent.prompt.split(/(?<=[.!?])\s+/).filter(line => !line.startsWith('Ты ')).slice(0, 3).join(' ')
    return {
      text: `Я ${agent.name}, ${agent.role.toLowerCase()}. Моя инструкция в команде\n\n> ${excerpt(own || agent.prompt, 300)}`,
      trace: ['Прочитана роль агента', 'Выбраны задачи из системного промпта'], actions: ['more'],
    }
  }
  if (/^(привет|здравствуй(те)?|добрый день|доброе утро)[!. ]*$/.test(text)) {
    return { text: `Привет! Я ${agent.name}, ${agent.role.toLowerCase()}. ${request.team ? 'На связи!' : 'Над чем поработаем сегодня?'}`, trace: ['Выбрана роль в команде'], actions: ['plan'] }
  }
  if (action === 'more') {
    const last = history.findLast(item => item.speaker?.id === agent.id)
    return {
      text: `Начнём с короткого черновика. ${last ? 'За основу возьму «'+excerpt(last.text, 50)+'».' : ''} Уточните аудиторию, срок и один критерий готовности. Тогда можно выбрать первый шаг.`,
      trace: ['Проверен предыдущий ответ', 'Составлен список уточнений'], actions: ['plan'],
    }
  }
  if (action === 'plan') return plans(/мальдив|путешеств|поездк|отпуск/i.test(history.findLast(m => !m.speaker)?.text || ''))
  if (action === 'script') return { ...openingPetya, text: 'Черновик готов. Начнём с вопроса зрителю и покажем две утренние привычки на разделённом экране.' }
  if (action === 'trends') return trends
  if (action === 'hooks') return hooks
  if (action === 'budget') return budget
  switch (agent.id) {
    case 'ivan':
      if (travel) return { text: 'Для поездки предлагаю сравнить даты по сезону и стоимости перелёта. Цены нужно будет проверить перед бронированием.' + handoff, trace: research, actions: ['plan'] }
      if (!request.team && /тренд|новост|иде[ияй]/.test(text)) return trends
      if (request.team && /бюджет|расход|реклам/.test(text)) return {
        text: 'Перед запуском рекламы я бы сравнил два хука на одной теме. Так будет видно, какой из них чаще досматривают.' + handoff,
        trace: research, actions: ['hooks'],
      }
      return {
        ...openingIvan,
        text: `По запросу «${topic}» предлагаю начать с вопроса аудитории и показать два контрастных примера в Reels.` + handoff,
      }
    case 'petya':
      if (travel) return { text: 'До отъезда предлагаю собрать запас из трёх роликов и запланировать публикации.' + handoff, trace: production, actions: ['plan'] }
      if (/хук/.test(text)) return hooks
      if (!request.team && /план|запуск/.test(text)) return { text: '**Запуск курса «Будь здоровым»**\n\n1. Спросить подписчиков о главной сложности.\n2. Снять Reels с разбором одного примера.\n3. Открыть лист ожидания и проверить спрос.', trace: production, actions: ['script', 'budget'] }
      return { ...openingPetya, text: (previous ? `${previous.name}, беру идею в работу. ` : '') + 'Вот сценарий на **30 секунд** с двумя параллельными сценами.' + handoff }
    case 'vasya':
      if (/подар|школ|забрать|реб[её]н/.test(text)) return {
        text: 'Оставим запас на дорогу и покупки. Вот черновик, точное время сверим с расписанием школы.',
        trace: planning, actions: ['more'],
        tasks: ['Уточнить время окончания уроков', 'Заказать подарки с самовывозом', 'Выехать в школу с запасом в 20 минут', 'Забрать покупки по дороге домой'].map(text => ({ text, done: false })),
      }
      if (/календар/.test(text) && !request.team) return { ...plans(false), text: 'Google Calendar пока отключён. Вот черновик расписания, события останутся в этом чате.' }
      return plans(travel)
    case 'igor':
      if (/налог|декларац/.test(text)) return { text: 'Уточните страну, налоговый режим и отчётный период. Без них нельзя точно определить срок подачи декларации.', trace: finance, actions: ['more'] }
      return { ...budget, text: (travel ? 'Выделим на отпуск отдельную строку. Нужны даты, число путешественников и доступная сумма.' : budget.text) + handoff }
    default: {
      const idea = /монтаж|видеограф/i.test(agent.role + agent.prompt) ? 'Сначала соберу черновой монтаж, затем добавлю субтитры и проверю темп первых трёх секунд.' :
        /таргет|реклам/i.test(agent.role + agent.prompt) ? 'Для теста подготовлю две аудитории и по одному объявлению с разным первым кадром.' :
        `Мой ориентир — «${excerpt(agent.prompt, 98)}». Начну с черновика по задаче «${topic}».`
      return {
        text: (previous ? `${previous.name}, подключаюсь. ` : '') + idea + handoff,
        trace: [`Выбрана роль «${agent.role}»`, 'Учтена инструкция агента'], actions: ['more'],
      }
    }
  }
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

function selectParticipants({ input, participants, team, action }: Request, demo: boolean) {
  if (team && action === 'brief') return { participants: [
    ...briefingSections.flatMap(s => participants.filter(a => a.id === s.id)),
    ...participants.filter(a => !briefingSections.some(s => s.id === a.id)),
  ] }
  if (!team || participants.length === 1) return { participants }
  const explicit = mentioned(participants, input.text)
  if (explicit.length) return { participants: explicit }
  const fallback = fallbackAgent(participants, input.text || input.files?.[0]?.name || '')
  return demo ? { participants: [fallback] } : { participants, routeFallbackId: fallback.id }
}

export class MockAgentProvider implements IAgentProvider {
  async run(request: Request, emit: (event: Event) => void, signal: AbortSignal) {
    const { participants } = selectParticipants(request, true)
    if (!request.action && window.desktop?.media) {
      const start = performance.now()
      emit({ type: 'status', agent: participants[0].id, status: 'thinking' })
      const local = await window.desktop.media.demo(request.input.text)
      signal.throwIfAborted()
      if (local) {
        const reply = { ...local, trace: [local.media.length ? 'Создан локальный PNG' : 'Демо-режим'], actions: [] }
        emit({ type: 'message', message: messageFrom(participants[0], reply, ((performance.now() - start) / 1000).toFixed(1)) })
        return
      }
    }
    request = { ...request, participants, team: participants.length > 1 }
    if (request.action === 'brief') {
      signal.throwIfAborted()
      participants.forEach((a, i) => emit({ type: 'message', message: messageFrom(a, compose(a, request, i), '0.0') }))
      return
    }
    for (const [index, agent] of request.participants.entries()) {
      signal.throwIfAborted()
      const start = performance.now()
      const status = (status: AgentStatus) => emit({ type: 'status', agent: agent.id, status })
      status('thinking')
      await pause(730 + index % 3 * 170, signal)
      const reply = compose(agent, request, index)
      status('speaking')
      emit({ type: 'message', message: messageFrom(agent, reply, ((performance.now() - start) / 1000).toFixed(1)) })
      await pause(670, signal)
      status('online')
    }
  }
}

export class CodexAgentProvider implements IAgentProvider {
  constructor(private readonly mode: 'codex' | 'api' = 'codex') {}

  async run(request: Request, emit: (event: Event) => void, signal: AbortSignal) {
    const cli = window.desktop?.codex
    if (!cli) throw new Error('Для работы с Codex откройте приложение Electron.')
    signal.throwIfAborted()
    const { input, history } = request
    const { participants, routeFallbackId } = selectParticipants(request, false)
    const team = participants.length > 1
    const id = input.id
    const payload: ChatPayload = {
      id, mode: this.mode, team, routeFallbackId, text: input.text, briefing: request.action === 'brief' && team,
      agents: participants.map(({ id, name, role, prompt }) => ({ id, name, role, prompt })),
      files: input.files?.map(({ name, text, path }) => ({ name, text, path })) || [],
      history: history.slice(-14).map(message => ({
        speaker: message.speaker?.name || 'Пользователь',
        text: [message.text, ...(message.media || []).map(item => item.name)].join('\n').slice(0, 4000),
      })),
    }
    const off = cli.onProgress(event => {
      if (event.id === id && !signal.aborted) emit({ type: 'trace', step: event.step, elapsed: event.elapsed, agentId: event.agentId })
    })
    const cancel = () => cli.cancel(id)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      emit({ type: 'status', agent: team ? 'team' : participants[0].id, status: 'thinking' })
      const { replies, trace, elapsed, videoMode } = await cli.chat(payload)
      signal.throwIfAborted()
      for (const reply of replies) {
        const agent = participants.find(a => a.id === reply.id)
        if (!agent) continue
        emit({ type: 'status', agent: agent.id, status: 'speaking' })
        const actions: Action[] = []
        if (!payload.briefing && !reply.media?.length) {
          actions.push('more')
          if (agent.id === 'ivan' && /новост|тренд|инфоповод|reels|рилс|ролик/i.test(reply.text + input.text)) actions.push('script')
          else if (/reels|рилс|ролик/i.test(reply.text)) actions.push('hooks')
          else if (/задач|расписани|план на/i.test(reply.text)) actions.push('plan')
        }
        const message = messageFrom(agent, { text: reply.text, trace, actions, media: reply.media, videoMode }, (elapsed / 1000).toFixed(1))
        emit({ type: 'message', message })
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      off()
    }
  }
}

export const providers: Record<Mode, IAgentProvider> = {
  codex: new CodexAgentProvider(), api: new CodexAgentProvider('api'), demo: new MockAgentProvider(),
}
