import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright-core'
import executablePath from 'electron'

// Isolated profile and synthetic media only. Tests never change a user's workspace.
const profile = await mkdtemp(join(tmpdir(), 'pagrysha-test-'))
const binary = process.env.PAGRYSHA_TEST_BINARY
const audio = process.env.PAGRYSHA_TEST_WAV
const app = await electron.launch({
  env: { ...process.env, CODEX_HOME: join(profile, 'codex') },
  executablePath: binary || executablePath,
  args: [
    '--user-data-dir=' + profile, '--use-fake-device-for-media-stream',
    ...(audio ? ['--use-file-for-fake-audio-capture=' + resolve(audio)] : []),
    ...(binary ? [] : ['.']),
  ],
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const by = (name, parent = page) => parent.getByRole('button', { name, exact: true })
  const click = async name => by(name).click()
  const modal = page.getByRole('dialog').last()
  const composer = page.getByRole('textbox', { name: 'Сообщение', exact: true })
  const idle = async () => by('Отправить').waitFor({ timeout: 20000 })
  const contacts = page.locator('.contact')
  const rows = page.locator('article.agent-row')
  const title = page.locator('h1').first()
  await page.locator('.sidebar-bottom button').last().click()
  assert.equal(await by('Codex CLI (Plus)').getAttribute('aria-pressed'), 'true')
  await click('Демо-режим')
  await click('Готово')
  await page.locator('.script-card').waitFor()
  assert.equal(await contacts.count(), 4)
  assert.equal(await rows.count(), 2)
  await page.locator('.trace-toggle').first().click()
  await page.locator('.trace li').first().waitFor()
  await page.locator('.script-card').click()
  await modal.getByText('Две привычки').waitFor()
  await page.keyboard.press('Escape')
  await click('Поиск по чату')
  await page.getByLabel('Поиск по сообщениям').fill('усталости')
  assert.equal(await rows.count(), 1)
  await click('Закрыть поиск')
  await click('Показать тренды')
  await idle()
  assert.match(await rows.last().innerText(), /Три идеи/)
  console.log('Team chat, script, search, trace and quick actions OK')

  await contacts.first().click()
  await click('Редактировать агента')
  assert.equal(await by('Удалить агента').count(), 0)
  await modal.getByLabel('Имя агента').fill('Ваня')
  await click('Сохранить')
  await composer.fill('черновик')
  await page.locator('.create-agent').click()
  await modal.getByLabel('Имя агента').fill('Саша')
  await modal.getByLabel('Роль').fill('Монтажёр')
  await modal.getByLabel('Системный промпт').fill('Монтируй короткие ролики.')
  for (const value of ['Изменить аватар', 'Капсула', 'Небесно-голубой', 'Очки',
    'Круглые очки', 'Аксессуары', 'Галстук-бабочка', 'Берет']) await click(value)
  await by('Закрыть', modal).click()
  await by('Создать агента', modal).click()
  await title.filter({ hasText: 'Саша' }).waitFor()
  await page.locator('input[type=file]').setInputFiles({
    name: 'example.txt', mimeType: 'text/plain', buffer: Buffer.from('Текст из вложения'),
  })
  await page.locator('.files').waitFor()
  await composer.fill('Посмотри **файл**')
  await composer.press('Enter')
  await idle()
  assert.match(await rows.first().innerText(), /Текст из вложения/)
  assert.equal(await page.locator('.user-bubble strong').innerText(), 'файл')
  await page.reload()
  await page.locator('.sent-file').waitFor()
  assert.equal(await contacts.count(), 5)
  await click('Редактировать агента')
  assert.equal(await modal.getByLabel('Системный промпт').inputValue(), 'Монтируй короткие ролики.')
  for (const value of ['Изменить аватар', 'Аксессуары']) await click(value)
  assert.equal(await by('Берет').getAttribute('aria-pressed'), 'true')
  assert.equal(await by('Галстук-бабочка').getAttribute('aria-pressed'), 'true')
  await by('Закрыть', modal).click()
  await click('Отмена')
  console.log('Presets, custom avatar, file, Markdown and persistence OK')

  await page.locator('.brief').click()
  await idle()
  assert.deepEqual((await rows.locator('.bubble-header > span').allTextContents()).slice(-5), ['Вася', 'Петя', 'Ваня', 'Игорь', 'Саша'])
  assert.deepEqual((await rows.locator('h3').allTextContents()).slice(-4),
    ['1. Записи и деньги', '2. Контент на утверждение', '3. Трафик и заявки', '4. Реклама'])
  await composer.fill('@Саша, сделай монтаж')
  await composer.press('Enter')
  await idle()
  assert.match(await rows.last().innerText(), /монтаж/)
  await composer.fill('@Вася, составь план')
  await composer.press('Enter')
  await idle()
  const task = page.getByRole('checkbox').first()
  await task.click()
  assert.equal(await task.getAttribute('aria-checked'), 'true')
  await composer.fill('Новая задача')
  await click('Отправить')
  await click('Остановить ответ')
  await idle()
  const count = await rows.count()
  await page.waitForTimeout(1000)
  assert.equal(await rows.count(), count)
  await contacts.last().click()
  await click('Меню чата')
  await click('Очистить чат')
  await click('Очистить')
  assert.equal(await rows.count(), 0)
  await click('Редактировать агента')
  await click('Удалить агента')
  await click('Удалить')
  assert.equal(await contacts.count(), 4)
  await page.locator('.sidebar-bottom button').last().click()
  await click('OpenAI API Key')
  await click('Готово')
  assert.equal(await rows.count(), 0)
  await page.keyboard.press('Control+Comma')
  assert.equal(await by('OpenAI API Key').getAttribute('aria-pressed'), 'true')
  await click('Сбросить данные')
  await click('Сбросить')
  await page.locator('.welcome').waitFor()
  assert.match(await contacts.first().innerText(), /Иван/)
  assert.equal(await rows.count(), 0)
  console.log('Briefing with custom agent, task state, cancellation, deletion, settings and reset OK')

  await click('Голосовой ввод')
  await page.locator('.mic.recording').waitFor({ timeout: 50000 })
  if (audio) await page.waitForFunction(() => document.querySelector('.composer textarea').value.length > 10, null, { timeout: 18000 })
  await click('Завершить диктовку')
  await page.locator('.mic.idle').waitFor()
  if (audio) {
    const words = await composer.inputValue()
    assert.match(words, /[а-яё]{3,}/i)
    console.log('Synthetic Russian dictation:', words)
  }
  if (audio) assert.equal(await page.locator('.toast').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Offline Russian model and microphone lifecycle OK')
} finally {
  await app.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
