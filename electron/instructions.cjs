const path = require('node:path')
const { lstat } = require('node:fs/promises')
const { check, readOptional, atomicWrite } = require('./storage.cjs')
const { skillText } = require('./skills.cjs')
const team = require('./team.json')

const start = '<!-- pagrysha:skills -->'
const end = '<!-- pagrysha:end -->'
const template = [
  '# Правила работы команды Pagrysha',
  '## Как работать',
  'Отвечай по-русски, ясно и кратко. Полноту определяет задача. Доводи работу до проверенного результата. Принимай обратимые решения самостоятельно. Спрашивай только о существенных неизвестных. Честно перечисляй то, что не удалось проверить.',
  'Воспроизводи ошибки и проверяй исправления. Сохраняй посторонние изменения в проекте. Интерфейсы проверяй на ширине 390px и 1440px. Открывай готовые файлы, перепроверяй расчёты и давай прямые ссылки на источники. Учитывай различия Windows и macOS, доступность встроенного Python и пути к инструментам.',
  '## Команда и бизнес',
  team.business, team.character,
  '## Иван и Петя',
  team.tcm,
  'Согласуй публикации, изменение календаря и отправку материалов третьим лицам. Для контента о здоровье разделяй редакторскую проверку и юридическое заключение. Не включай личные данные пациентов в контент и поисковые запросы.',
].join('\n\n')

async function syncInstructions({ cwd, skills }) {
  const file = path.join(cwd, 'AGENTS.md')
  const info = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  check(!info || info.isFile(), 'AGENTS.md должен быть обычным файлом.')
  const before = await readOptional(file)
  const text = before ? before.toString('utf8') : template
  check(!before || before.equals(Buffer.from(text)), 'Сохраните AGENTS.md в UTF-8. Исходный файл не изменён.')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const first = text.indexOf(start), last = text.indexOf(end)
  check((first === -1 && last === -1) || (first >= 0 && last > first &&
    first === text.lastIndexOf(start) && last === text.lastIndexOf(end)),
  'Проверьте границы раздела навыков Pagrysha в AGENTS.md.')
  const active = skillText(skills)
  const block = [start, 'Для новостей в первую очередь проверяй российские первоисточники и указывай прямые ссылки.',
    '## Почта', team.mail, '## Создание материалов', team.editorial, team.video, 'Записывай файлы только в рабочей папке в режиме создания медиа.',
    '## Навыки Pagrysha', active || 'Дополнительные навыки выключены.', end]
    .join('\n\n').replace(/\r?\n/g, eol)
  const updated = first >= 0
    ? text.slice(0, first) + block + text.slice(last + end.length)
    : text + eol + eol + block + eol
  if (updated !== text) await atomicWrite(file, updated, before)
}

module.exports = { syncInstructions }
