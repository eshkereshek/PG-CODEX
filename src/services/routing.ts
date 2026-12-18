import type { Agent } from '../config/agents'

function normalize(value: string) {
  return value.toLowerCase().replaceAll('ё', 'е').trim().replace(/\s+/g, ' ')
}

// Unicode boundaries also work for Cyrillic names and names containing punctuation.
function includesName(text: string, value: string) {
  const name = normalize(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return name && new RegExp(`(?:^|[^\\p{L}\\p{N}_])${name}(?![\\p{L}\\p{N}_])`, 'u').test(text)
}

export function mentioned(agents: Agent[], value: string) {
  const text = normalize(value)
  const tagged = agents.filter(a => includesName(text, '@' + a.name) || includesName(text, '@' + a.id))
  return tagged.length ? tagged : agents.filter(a => includesName(text, a.name))
}

const subjects: [RegExp, RegExp][] = [
  [/чек[иа]? |акт[ыа]? |счет|юkassa|tribute|оплат/, /бухгалтер|финанс/],
  [/gmail|почт|письм|писем|входящ/, /ассистент|помощник/],
  [/бюджет|налог|бухгалтер|расход|доход|прибыл|финанс|декларац|смет|cash organizer|\.xlsx|\.csv/, /бухгалтер|финанс/],
  [/тренд|новост|конкурент|инфоповод|виральн|трафик|заявк/, /новост|тренд/],
  [/сценари|продюс|рилс|reels|видео|ролик|контент|запуск|хук/, /продюс|сценар/],
  [/план|школ|календар|задач|поездк|расписани|встреч|напомн|сегодня/, /ассистент|помощник/],
]

export function fallbackAgent(agents: Agent[], value: string) {
  const text = normalize(value)
  // Matching a custom role also works for agents added after first launch.
  const roleMatch = agents.find(a => normalize(a.role).split(/[^\p{L}\d]+/u)
    .some(word => word.length >= 5 && text.includes(word.slice(0, 6))))
  if (roleMatch) return roleMatch
  for (const [topic, role] of subjects) {
    if (!topic.test(text)) continue
    const match = agents.find(a => role.test(normalize(a.role)))
    if (match) return match
  }
  return agents.find(a => /ассистент|помощник/.test(normalize(a.role))) || agents[0]
}
