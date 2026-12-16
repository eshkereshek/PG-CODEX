const { randomUUID } = require('node:crypto')
const { check } = require('./storage.cjs')

const writing = {
  id: 'human-writing', builtin: true, enabled: true, name: 'Живой текст (Анти-ИИ фильтр)',
  text: 'Пиши живым человеческим языком, без канцелярита и робо-штампов. СТРОГО ЗАПРЕЩЕНО использовать длинные тире (—), конструкции вроде "это не просто X, а целый Y", вводные клише ("в современном мире", "давайте разберемся", "важно отметить", "ключевой аспект", "в заключение") и искусственный пафос. Пиши понятно, образно и по делу',
}

function loadSkills(saved = []) {
  check(Array.isArray(saved))
  return [
    { ...writing, enabled: saved.find(s => s.id === writing.id)?.enabled !== false },
    ...saved.filter(s => s.id !== writing.id).map(s => ({ ...s, builtin: false })),
  ]
}

function editSkills(skills, patch) {
  check(patch && ['save', 'toggle', 'delete'].includes(patch.op))
  const previous = skills.find(s => s.id === patch.id)
  if (patch.op === 'toggle') {
    check(previous && typeof patch.enabled === 'boolean')
    return skills.map(s => s === previous ? { ...s, enabled: patch.enabled } : s)
  }
  check(!previous?.builtin, 'Встроенный навык можно только включить или выключить.')
  if (patch.op === 'delete') {
    check(previous)
    return skills.filter(s => s !== previous)
  }
  check(!patch.id || previous)
  check(previous || skills.length < 13, 'Можно добавить до 12 своих навыков.')
  const name = typeof patch.name === 'string' && patch.name.trim()
  const text = typeof patch.text === 'string' && patch.text.trim()
  check(name && name.length <= 60 && text && text.length <= 4000 && !/[\n\r]/.test(name) &&
    !/<!--\s*pagrysha/i.test(name + text), 'Проверьте название и инструкции навыка.')
  check(!skills.some(s => s !== previous && s.name.toLowerCase() === name.toLowerCase()), 'Такой навык уже есть.')
  return previous ? skills.map(s => s === previous ? { ...s, name, text } : s)
    : [...skills, { id: randomUUID(), builtin: false, name, text, enabled: true }]
}

function skillText(skills) {
  return skills.filter(s => s.enabled).map(s => `### ${s.name}\n\n${s.text}`).join('\n\n')
}

module.exports = { loadSkills, editSkills, skillText }
