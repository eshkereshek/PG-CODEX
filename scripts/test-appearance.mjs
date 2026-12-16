import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import electron from 'electron'

const profile = await mkdtemp(join(tmpdir(), 'pagrysha-style-'))
const binary = process.env.PAGRYSHA_TEST_BINARY
const exported = join(profile, 'theme.json')
const app = await _electron.launch({
  executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])],
  env: { ...process.env, CODEX_HOME: join(profile, 'codex') },
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const field = name => page.getByLabel(name, { exact: true })
  const color = (selector, property = 'backgroundColor') =>
    page.locator(selector).first().evaluate((el, key) => getComputedStyle(el)[key], property)
  const settings = async () => {
    await page.locator('.sidebar-bottom button').last().click()
    await click('Внешний вид')
  }
  await settings()
  await page.emulateMedia({ colorScheme: 'dark' })
  await click('Системный')
  assert.equal(await color('.shell'), 'rgb(23, 23, 20)')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(() => document.documentElement.dataset.scheme === 'light')
  assert.equal(await color('.shell'), 'rgb(250, 249, 245)')
  await click('Тёмный')
  await field('Тема').selectOption('Absolutely')
  await field('Фон HEX').fill('#244252')
  await field('Цвет переднего плана HEX').fill('F4F4ED')
  await field('Акцентный цвет').fill('#2254ee')
  await field('Шрифт').selectOption('JetBrains Mono')
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await color('.settings-main'), 'rgb(36, 66, 82)')
  assert.equal(await color('.shell', 'color'), 'rgb(244, 244, 237)')
  assert.equal(await color('.composer .send'), 'rgb(34, 84, 238)')
  assert.equal(await color('.composer .send', 'color'), 'rgb(255, 255, 255)')
  assert.match(await color('.settings-group button', 'fontFamily'), /JetBrains Mono/)
  // Exercise the real Electron download without displaying a Save As dialog.
  await app.evaluate(({ session }, dest) => {
    session.defaultSession.once('will-download', (_, item) => {
      item.setSavePath(dest)
      item.once('done', (_, state) => { globalThis.saved = state === 'completed' })
    })
  }, exported)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async value => { window.copiedTheme = value }
  })
  await click('Скопировать тему')
  const theme = JSON.parse(await page.evaluate(() => window.copiedTheme))
  assert.deepEqual(theme.dark, { accent: '#2254EE', bg: '#244252', fg: '#F4F4ED' })
  await click('Скачать тему')
  for (let i = 0; i < 80; i++) {
    if (await app.evaluate(() => globalThis.saved)) break
    await page.waitForTimeout(100)
  }
  assert.deepEqual(JSON.parse(await readFile(exported, 'utf8')), theme)
  await page.reload()
  await page.locator('.composer').waitFor()
  assert.equal(await color('.shell'), 'rgb(36, 66, 82)')
  await settings()
  assert.equal(await field('Шрифт').inputValue(), 'JetBrains Mono')
  await click('Сбросить оформление')
  await click('Импортировать тему')
  await page.locator('dialog textarea').fill(JSON.stringify({ ...theme, font: 'url(file:///untrusted)' }))
  await click('Применить')
  await page.locator('.settings-error').waitFor()
  assert.equal(await color('.shell'), 'rgb(23, 23, 20)')
  await page.locator('.theme-file input').setInputFiles(exported)
  await page.getByText('Тема импортирована').waitFor()
  assert.equal(await color('.shell'), 'rgb(36, 66, 82)')
  await field('Тема').selectOption('Nordic Light')
  await page.locator('.settings-heading .icon-btn').click()
  assert.equal(await color('.shell'), 'rgb(243, 247, 252)')
  await page.locator('.contact').first().click()
  await click('Выбрать аватар')
  await click('Привидение')
  await click('Аксессуары')
  await click('Наушники')
  await page.locator('.dot-close').click()
  await page.reload()
  await click('Выбрать аватар')
  assert.equal(await page.getByRole('button', { name: 'Привидение' }).getAttribute('aria-pressed'), 'true')
  await click('Аксессуары')
  assert.equal(await page.getByRole('button', { name: 'Наушники' }).getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log('System appearance, global CSS, theme import/export, persistence and avatar editor OK')
} finally {
  await app.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
