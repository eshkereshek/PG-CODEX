import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, copyFile, realpath } from 'node:fs/promises'
import { join, delimiter } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron } from 'playwright-core'
import electron from 'electron'
import { parseRoute } from '../electron/codex.cjs'
import { makeSources } from './video-fixture.mjs'

// Offline, isolated end-to-end test. Capture only requests sent to our synthetic CLI.
const profile = await mkdtemp(join(tmpdir(), 'pagrysha-ui-'))
const work = join(profile, 'Тест проекта & файлы')
const home = join(profile, 'codex-home')
const fake = join(profile, 'bin')
for (const dir of [home, work, fake]) await mkdir(dir)
const log = join(home, 'calls.jsonl')
const document = join(profile, 'План & идеи.md')
const sheet = join(profile, 'Расходы.csv')
const picture = join(profile, 'Фото.png')
await writeFile(document, 'Тестовое вложение')
await writeFile(sheet, 'Бюджет,123')
await copyFile('build/icon.png', picture)
await copyFile(picture, join(home, 'sample.png'))
const cli = String.raw`#!/usr/bin/env node
const fs = require('node:fs')
const args = process.argv.slice(2)
if (args[0] === 'app-server') {
  require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
    const { id, method } = JSON.parse(line)
    if (method === 'initialized') return
    const result = method === 'account/rateLimits/read' ? {
      accountId: 'private-test', rateLimits: { planType: 'plus', credits: { hasCredits: false, balance: '0' } },
      rateLimitsByLimitId: { codex: {
        primary: { windowDurationMins: 300, usedPercent: 43, resetsAt: Math.floor(Date.now()/1000) + 3600 },
        secondary: { windowDurationMins: 10080, usedPercent: 38, resetsAt: Math.floor(Date.now()/1000) + 259200 },
      } },
    } : { data: [] }
    console.log(JSON.stringify({ id, result }))
  })
}
else if (args[0] === '--version') console.log('codex-cli 0.177.4')
else if (args[0] === 'login') console.log('Logged in using ChatGPT')
else {
  const prompt = fs.readFileSync(0, 'utf8')
  fs.appendFileSync(process.env.CODEX_HOME + '/calls.jsonl', JSON.stringify({ args, cwd: process.cwd(), prompt }) + '\n')
  const router = prompt.includes('Выбери минимальный состав')
  const briefing = prompt.includes('Подготовь утренний брифинг команды')
  if (router && prompt.includes('проверка остановки')) {
    setTimeout(() => process.exit(0), 10000)
    return
  }
  const video = prompt.includes('Каталог исходников: ')
  let plan
  if (video) {
    const sources = JSON.parse(prompt.split('Каталог исходников: ')[1].split('\n')[0])
    const id = name => sources.find(s => s.name.endsWith(name)).id
    plan = { aspect: '9:16', clips: [{ source: id('Эксперт.mp4'), bottom: id('Вставка.mov'), seconds: 2 }],
      summary: 'Эксперт сверху, второй ракурс снизу. Сохранил голос эксперта.' }
  }
  if (prompt.includes('инструментом image_generation')) {
    const thread_id = require('node:crypto').randomUUID()
    const dir = process.env.CODEX_HOME + '/generated_images/' + thread_id
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(dir + '/test.png', fs.readFileSync(process.env.CODEX_HOME + '/sample.png'))
    console.log(JSON.stringify({ type: 'thread.started', thread_id }))
  }
  const answer = video ? JSON.stringify(plan) :
    briefing ? JSON.stringify({ records: 'Реестр', content: 'План', traffic: 'Просмотры', ads: 'Расход' }) :
    router ? (prompt.includes('сбой') ? 'invalid' : '["petya"]') :
    '## Идея для Reels\n\nОдин тезис на ролик. Вот план съёмки.\n\n1. Начните с вопроса.\n2. Покажите пример.\n\n[Посмотреть пример](https://example.org/reels) и https://www.example.org/long/page?first=1&second=2'
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: answer } }))
  console.log(JSON.stringify({ type: 'turn.completed' }))
}
`
const win = process.platform === 'win32'
const cliDir = win ? join(fake, 'node_modules', '@openai', 'codex', 'bin') : fake
await mkdir(cliDir, { recursive: true })
await writeFile(join(cliDir, win ? 'codex.js' : 'codex'), cli, { mode: 0o700 })
const env = { ...process.env, CODEX_HOME: home }
const key = Object.keys(env).find(k => k.toLowerCase() === 'path')
env[key] = fake + delimiter + env[key]
const binary = process.env.PAGRYSHA_TEST_BINARY
const app = await _electron.launch({
  executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])], env,
})
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(10000)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const calls = async () => (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  const shot = async name => {
    if (!process.env.PAGRYSHA_SCREENSHOTS) return
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(process.env.PAGRYSHA_SCREENSHOTS, name + '.png') })
  }
  const input = page.getByRole('textbox', { name: 'Сообщение', exact: true })
  const send = async (prompt, expected) => {
    const n = await page.locator('.agent-bubble').count()
    await input.fill(prompt)
    await input.press('Enter')
    await page.locator('.agent-bubble').nth(n).or(page.locator('.toast')).first().waitFor({ timeout: 20000 })
    assert.deepEqual(await page.locator('.toast').allTextContents(), [])
    assert.deepEqual((await page.locator('.bubble-header > span').allTextContents()).slice(n), [expected])
  }
  const settings = async () => {
    await page.locator('.sidebar-bottom button').last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Агенты', exact: true }).click()
    await page.locator('.folder-choice').waitFor()
  }
  await app.evaluate(({ dialog, shell }, { work, document, sheet, picture }) => {
    globalThis.dialogs = []
    const queue = [[work], [document, sheet], [], [], [], [picture]]
    dialog.showOpenDialog = async (_window, options) => {
      globalThis.dialogs.push(options)
      const filePaths = queue.shift()
      return { filePaths, canceled: !filePaths.length }
    }
    shell.openExternal = async url => { globalThis.opened = url }
  }, { work, document, sheet, picture })
  const status = await page.evaluate(() => window.desktop.codex.status())
  assert.ok(status.path?.startsWith(fake) && status.authorized, 'Expected isolated CLI')
  await click('Лимиты Codex')
  const usage = page.locator('#usage-panel')
  await usage.getByText('57% осталось').waitFor()
  await usage.getByText('62% осталось').waitFor()
  assert.match(await usage.innerText(), /Plus/)
  assert.doesNotMatch(JSON.stringify(await page.evaluate(() => window.desktop.codex.usage())), /private-test/)
  await shot('usage')
  await click('Управлять использованием')
  assert.equal(await app.evaluate(() => globalThis.opened), 'https://chatgpt.com/settings/usage')
  await page.keyboard.press('Escape')
  await usage.waitFor({ state: 'hidden' })
  await settings()
  await shot('agent-settings')
  await click('Выбрать папку')
  await page.getByText(work, { exact: true }).waitFor()
  const model = page.getByLabel('Модель Codex')
  const imageModel = page.getByLabel('Модель изображений')
  assert.equal(await imageModel.inputValue(), 'gpt-image-2.6-flare')
  await imageModel.selectOption('gpt-image-2.6-sunburst')
  assert.equal(await model.inputValue(), 'gpt-6.3-astra')
  assert.equal(await page.locator('.effort button').count(), 6)
  assert.match(await page.locator('.effort button[aria-pressed=true]').innerText(), /medium/)
  await model.selectOption('gpt-6.2-sol')
  assert.ok(await model.locator('option').count() >= 10)
  await page.locator('.effort button').nth(2).click()
  await page.locator('.effort button[aria-pressed=true]:not(:disabled)').filter({ hasText: 'high' }).waitFor()
  await model.selectOption('custom')
  await page.getByLabel('Имя модели').fill('model-test')
  await click('Готово')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  const prefs = await page.evaluate(() => window.desktop.preferences.read())
  assert.equal(prefs.cwd, work)
  assert.equal(prefs.model, 'model-test')
  assert.equal(prefs.effort, 'high')
  assert.equal(prefs.imageModel, 'gpt-image-2.6-sunburst')
  await assert.rejects(page.evaluate(() => window.desktop.preferences.setImageModel('other')))
  await assert.rejects(page.evaluate(() => window.desktop.preferences.setModel('bad model', 'low')))
  await assert.rejects(page.evaluate(() => window.desktop.preferences.setModel('ok', 'invalid')))
  console.log('Native folder, presets, custom model, effort and persistence OK')

  const formats = ['pdf,doc,docx,txt,md', 'xlsx,xls,csv', 'mp4,mov,png,jpg,jpeg,webp', '*']
  for (const [i, title] of ['Документы', 'Таблицы', 'Медиа / Видео', 'Любой файл'].entries()) {
    await click('Прикрепить файл')
    if (i === 0) await shot('files-menu')
    await click(title)
    await page.locator('.attach:not(:disabled)').waitFor()
    const options = await app.evaluate(() => globalThis.dialogs.at(-1))
    assert.deepEqual(options.properties, ['openFile', 'multiSelections'])
    assert.equal(options.filters[0].extensions.join(','), formats[i])
  }
  await shot('file-cards')
  await click('Убрать Расходы.csv')
  assert.equal(await page.locator('.files > span').count(), 1)
  await send('Предложи сценарий', 'Петя')
  const [route, actual] = await calls()
  assert.ok(actual.args.includes('read-only') && route.args.includes('read-only'))
  assert.equal(actual.cwd, work)
  assert.equal(route.cwd, work)
  assert.ok(route.args.includes('model_reasoning_effort=low'))
  assert.ok(route.args.includes('gpt-6.2-sol') && route.args.includes('web_search="disabled"'))
  assert.ok(actual.args.includes('web_search="live"'))
  assert.ok(actual.args.some(s => s.includes('@oevortex/ddg_search@latest')))
  assert.ok(actual.prompt.includes('Пиши живым человеческим языком'))
  assert.ok(!route.prompt.includes('Тестовое вложение') && !route.prompt.includes('Системная инструкция'))
  assert.ok(actual.args.includes('model_reasoning_effort=high') && actual.args.includes('model-test'))
  assert.ok(actual.prompt.includes(JSON.stringify(document)) && actual.prompt.includes('Тестовое вложение'))
  assert.ok(!actual.prompt.includes(JSON.stringify(sheet)))
  assert.ok(!actual.args.includes(document))
  assert.ok(!(await page.evaluate(() => localStorage.getItem('pagrysha.workspace.v1'))).includes('Тестовое вложение'))
  const links = page.locator('.agent-bubble .web-chip')
  assert.deepEqual(await links.allTextContents(), ['Посмотреть пример', 'example.org'])
  await links.first().click()
  assert.equal(await app.evaluate(() => globalThis.opened), 'https://example.org/reels')
  await assert.rejects(page.evaluate(() => window.desktop.openExternal('file:///unavailable')))
  await shot('formatted')
  await page.evaluate(async () => {
    await window.desktop.preferences.setSearch(false)
    await window.desktop.skills.edit({ op: 'toggle', id: 'human-writing', enabled: false })
    await window.desktop.skills.edit({ op: 'save', name: 'Стиль', text: 'Укажи валюту рядом с суммой.' })
  })
  console.log('Dialog filters, previews, attachment paths and external link IPC OK')

  await send('Игорь, проверь бюджет', 'Игорь')
  const direct = (await calls()).at(-1)
  assert.ok(direct.args.includes('web_search="disabled"'))
  assert.ok(!direct.prompt.includes('Пиши живым человеческим языком'))
  assert.ok(direct.prompt.includes('Укажи валюту рядом с суммой.'))
  await send('@ИГОРЬ, дай ответ', 'Игорь')
  assert.equal((await calls()).length, 4)
  await send('Проверка налога, сбой', 'Игорь')
  assert.equal((await calls()).length, 6)
  assert.ok((await calls()).at(-1).prompt.includes('Твоё имя — Игорь'))
  await input.fill('проверка остановки')
  await input.press('Enter')
  await page.getByText(/Подбор участников по задаче/).last().waitFor()
  for (let i = 0; i < 80 && (await calls()).length === 6; i++) await page.waitForTimeout(100)
  await click('Остановить ответ')
  await page.waitForTimeout(800)
  assert.equal((await calls()).length, 7, 'Cancelled routing must not start a fallback chat')
  for (const invalid of ['null', '{}', '[]', '["other"]', '["petya","petya"]', '["petya",1]', 'argument ["petya"]']) {
    assert.throws(() => parseRoute(invalid, [{ id: 'petya' }]))
  }
  assert.ok(await page.evaluate(() => {
    const header = document.querySelector('.topbar').getBoundingClientRect()
    const thread = document.querySelector('.thread')
    thread.scrollTop = 90
    return thread.getBoundingClientRect().top >= header.bottom && document.elementsFromPoint(header.x + 120, header.bottom - 3)
      .every(el => !el.closest('.thread'))
  }))
  console.log('Selection, direct mentions, malformed router output and clipping OK')
  await page.locator('.brief').click()
  await page.locator('.agent-bubble h3').nth(3).waitFor()
  assert.deepEqual((await page.locator('.bubble-header > span').allTextContents()).slice(-4), ['Вася', 'Петя', 'Иван', 'Игорь'])
  assert.match((await calls()).at(-1).prompt, /YANDEX_DIRECT_TOKEN/)
  assert.deepEqual(await page.locator('.agent-bubble h3').allTextContents().then(h => h.slice(-4)),
    ['1. Записи и деньги', '2. Контент на утверждение', '3. Трафик и заявки', '4. Реклама'])
  await page.locator('.contact').first().click()
  await click('Редактировать агента')
  await click('Изменить аватар')
  for (const name of ['Аксессуары', 'Без аксессуаров', 'Сирень', 'Наушники', 'Кепка', 'Корона',
    'Искра', 'Очки', 'Круглые очки', 'Глаза', 'Подмигивающий', 'Текстуры', 'Глянец', 'Градиент', 'Зернистая']) {
    await click(name)
    assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
  }
  await shot('avatar-options')
  await click('Загрузить своё фото')
  await page.locator('.dot-hero .avatar-photo').waitFor()
  await page.locator('.dot-close').click()
  await page.locator('.preview .avatar-photo').waitFor()
  await click('Сохранить')
  await page.reload()
  await page.locator('.contact .avatar-photo').first().waitFor()
  await click('Редактировать агента')
  await click('Изменить аватар')
  await click('Вернуть персонажа')
  await click('Глаза')
  assert.equal(await button('Подмигивающий').getAttribute('aria-pressed'), 'true')
  await click('Очки')
  assert.equal(await button('Круглые очки').getAttribute('aria-pressed'), 'true')
  await click('Текстуры')
  assert.equal(await button('Зернистая').getAttribute('aria-pressed'), 'true')
  await page.locator('.dot-close').click()
  await click('Сохранить')
  assert.equal(await page.locator('.avatar-photo').count(), 0)
  await page.locator('.composer input[type=file]').setInputFiles(sheet)
  await page.locator('.files').waitFor()
  await send('Проверь таблицу', 'Иван')
  assert.ok((await calls()).at(-1).prompt.includes(JSON.stringify(sheet)))
  await button('Сценарий · Петя').last().click()
  await page.locator('.bubble-header > span').filter({ hasText: 'Петя' }).first().waitFor()
  assert.match((await calls()).at(-1).prompt, /Один тезис на ролик/)
  assert.match((await calls()).at(-1).prompt, /Твоё имя — Петя/)
  await click('Сделать обложку / картинку')
  assert.ok((await input.inputValue()).startsWith('Сделай обложку'))
  await page.evaluate(() => window.desktop.preferences.setModel('gpt-6.2-sol', 'low'))
  await send('Сделай обложку для Reels «Утро без усталости»', 'Петя')
  assert.ok((await calls()).at(-1).args.includes('workspace-write'))
  assert.ok((await calls()).at(-1).args.includes('shell_tool'))
  assert.match(await page.locator('.agent-bubble').last().innerText(), /Codex · ChatGPT/)
  await page.waitForFunction(() => document.querySelector('.media-preview img')?.naturalWidth === 1080)
  await app.evaluate(({ shell, clipboard }) => {
    shell.showItemInFolder = file => { globalThis.revealed = file }
    clipboard.writeImage = img => { globalThis.copied = img.getSize() }
  })
  await click('Копировать')
  await button('Скопировано').waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.copied), { width: 1080, height: 1920 })
  await click('Открыть в папке')
  const resolved = await realpath(work)
  assert.ok((await app.evaluate(() => globalThis.revealed)).startsWith(join(resolved, 'output', 'images')))
  await makeSources(work)
  await click('Исходники проекта')
  await page.getByLabel('Поиск исходников').fill('Эксперт')
  await page.getByRole('checkbox', { name: /Эксперт.mp4/ }).click()
  await shot('project')
  await click('Выбрать · 1')
  await click('Убрать Эксперт.mp4')
  const hasFFmpeg = await page.evaluate(() => window.desktop.media.ffmpeg())
  assert.ok(hasFFmpeg, 'FFmpeg should ship with the application')
  await click('Смонтировать Reels')
  assert.ok((await input.inputValue()).startsWith('Смонтируй Reels'))
  if (hasFFmpeg) {
    await send('Смонтируй Reels: split-screen 9:16', 'Петя')
    const montage = (await calls()).at(-1)
    for (const flag of ['workspace-write', 'gpt-6.3-astra', 'model_reasoning_effort=high',
      'sandbox_workspace_write.writable_roots=[]', 'sandbox_workspace_write.exclude_slash_tmp=true']) assert.ok(montage.args.includes(flag))
    assert.equal(montage.cwd, work)
    await page.locator('.agent-bubble .video-badge').filter({ hasText: '🎬 GPT-6.3 Astra • High' }).waitFor()
    assert.ok(!montage.args.includes('--image'))
    assert.match(montage.prompt, /Мои съёмки\/Камера\/Эксперт.mp4/)
    await page.waitForFunction(() => document.querySelector('.media-preview video')?.videoHeight === 1920)
    await page.locator('video').evaluate(async el => { await el.play(); el.currentTime = 1; el.pause() })
    await click('Показать в папке')
    assert.ok((await app.evaluate(() => globalThis.revealed)).startsWith(join(resolved, 'output', 'videos', 'edit-')))
  }
  await page.reload()
  await page.waitForFunction(() => document.querySelector('.media-preview img')?.naturalWidth === 1080)
  for (const width of [390, 1440]) {
    await app.evaluate(({ BrowserWindow }, width) => {
      BrowserWindow.getAllWindows()[0].setContentSize(width, width === 390 ? 844 : 900)
    }, width)
    await page.waitForFunction(width => window.innerWidth === width, width)
    await page.waitForTimeout(300)
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body,.thread,.agent-bubble,.composer,.media-preview,.creative-actions,video,.media-preview img')]
      .filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1)
      .map(el => [el.tagName, el.className, el.scrollWidth, el.clientWidth]))
    assert.deepEqual(overflow, [])
    for (const media of ['img', ...(hasFFmpeg ? ['video'] : [])]) {
      await page.locator('.media-preview ' + media).evaluate(el => el.closest('article').scrollIntoView({ block: 'center' }))
      await shot(media + '-' + width)
    }
  }
  await send('Предложи сценарий для Reels', 'Петя')
  const after = (await calls()).at(-1)
  assert.ok(after.args.includes('read-only') && after.args.includes('gpt-6.2-sol') && after.args.includes('model_reasoning_effort=low'))
  console.log('Media previews, workspace isolation, model override, reload, 390/1440 layouts OK')
  await settings()
  await click('Вернуть папку приложения')
  await page.getByText(prefs.defaultFolder, { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Avatar details, photo import, reload and reset OK')
} finally {
  await app.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
