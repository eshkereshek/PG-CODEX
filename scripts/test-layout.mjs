import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron } from 'playwright-core'
import electron from 'electron'

// Keep both the chat database and all Codex preferences isolated.
const profile = await mkdtemp(join(tmpdir(), 'pagrysha-layout-'))
const home = join(profile, 'codex-home')
const screenshots = process.env.PAGRYSHA_SCREENSHOTS
const binary = process.env.PAGRYSHA_TEST_BINARY
let app
try {
  await mkdir(home)
  if (screenshots) await mkdir(screenshots, { recursive: true })
  app = await _electron.launch({
    executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])],
    env: { ...process.env, CODEX_HOME: home },
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const by = (name, root = page) => root.getByRole('button', { name, exact: true })
  const sidebar = page.locator('#sidebar')
  const tab = name => by(name, page.locator('.settings-tabs')).click()
  const close = async () => {
    const dialogs = await page.locator('dialog[open]').all()
    await by('Закрыть', dialogs.at(-1)).click()
    await dialogs.at(-1).waitFor({ state: 'detached' })
  }
  const check = async (label, capture = true) => {
    // Let the spring and the drawer transition settle before measuring hit targets.
    await page.waitForTimeout(380)
    const overflow = await page.evaluate(() => {
      const roots = document.querySelectorAll('html,body,.shell,main,.topbar,.thread,.composer,.sidebar,.dialog-content,.settings-panel,.settings-tabs,.settings-scroll,.settings-body,.builder-grid,.connector-row,.mode-selector,.appearance,.style-row,.style-controls,.dot-grid,.dot-tabs,.dot-options,.dot-colors')
      return [...roots].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
        .map(el => [el.className || el.tagName, el.scrollWidth, el.clientWidth])
    })
    assert.deepEqual(overflow, [], 'Horizontal overflow on ' + label + ': ' + JSON.stringify(overflow))
    if (screenshots && capture) await page.screenshot({ path: join(screenshots, label + '.png'), scale: 'css' })
  }
  await page.locator('.composer').waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [390, 1440]) {
    await app.evaluate(({ BrowserWindow }, width) => {
      BrowserWindow.getAllWindows()[0].setContentSize(width, width === 390 ? 844 : 900)
    }, width)
    await page.waitForFunction(width => window.innerWidth === width, width)
    const narrow = width === 390
    const openSidebar = async () => {
      if (narrow) await by('Открыть боковое меню').click()
      await sidebar.waitFor()
    }
    if (process.platform !== 'darwin') {
      for (const title of ['Свернуть', 'Развернуть', 'Закрыть окно']) await by(title).waitFor()
    }
    if (narrow) {
      await by('Открыть боковое меню').waitFor()
      await sidebar.waitFor({ state: 'hidden' })
      await check('welcome-390')
      await openSidebar()
      await check('sidebar-390')
      await page.keyboard.press('Escape')
      await sidebar.waitFor({ state: 'hidden' })
      await openSidebar()
      await by('Закрыть боковое меню').click()
      await sidebar.waitFor({ state: 'hidden' })
    } else {
      await by('Открыть боковое меню').waitFor({ state: 'hidden' })
    }
    await openSidebar()
    await page.locator('.sidebar-bottom button').last().click()
    await by('Демо-режим').click()
    await check('engine-' + width)
    const nav = await page.locator('.settings-tabs').boundingBox()
    const body = await page.locator('.settings-body').boundingBox()
    assert.ok(nav.x + nav.width <= body.x, 'Settings must show a left column')
    if (!narrow) {
      await page.getByLabel('Поиск настроек').fill('модель')
      assert.equal(await page.locator('.settings-group button').count(), 1)
    }
    await tab('Агенты')
    await page.locator('.folder-choice').waitFor()
    await check('agent-settings-' + width)
    await tab('Внешний вид')
    assert.equal(await page.locator('.style-row').count(), 6)
    await page.getByLabel('Тема', { exact: true }).selectOption('Absolutely')
    await check('appearance-' + width)
    await by('Светлый').click()
    await check('appearance-light-' + width)
    await page.getByLabel('Шрифт', { exact: true }).selectOption('JetBrains Mono')
    await page.evaluate(() => document.fonts.ready)
    await check('mono-' + width, false)
    await by('Сбросить оформление').click()
    await tab('Навыки')
    await page.locator('.skill-card').first().waitFor()
    await check('skills-' + width)
    await by('Создать навык').click()
    await page.locator('.skill-editor').waitFor()
    await check('skill-editor-' + width, false)
    await close()
    await tab('Коннекторы MCP')
    await page.locator('.new-server:not(:disabled)').waitFor()
    await check('mcp-' + width)
    for (const name of ['Настроить Google Calendar', 'Настроить Postmypost MCP', 'Настроить Web Search / Fetch', 'Добавить свой MCP-сервер']) {
      await by(name).click()
      await page.locator('.connector-editor').waitFor()
      await check(name + ' ' + width, false)
      await close()
    }
    await tab('API-ключи')
    await by('Добавить ключ Tavily Search').click()
    await check('api-' + width)
    await close()
    await openSidebar()
    await sidebar.locator('.group-button').click()
    await page.locator('.agent-bubble').first().waitFor()
    await page.locator('.thread').evaluate(el => { el.scrollTop = 0 })
    await check('layout-' + width)
    await by('Поиск по чату').click()
    await page.locator('.search-row').waitFor()
    await check('search-' + width, false)
    await by('Закрыть поиск').click()
    await openSidebar()
    await sidebar.locator('.contact').first().click()
    await by('Выбрать аватар').click()
    assert.equal(await page.locator('.dot-grid > button').count(), 10)
    await check('presets-' + width)
    await by('Лягушка с бабочкой').click()
    await page.locator('.dot-pencil').click()
    assert.equal(await page.locator('.dot-grid > button').count(), 11)
    assert.equal(await page.locator('.dot-colors button').count(), 10)
    await by('Назад').click()
    await by('Мой персонаж').click()
    await close()
    await by('Редактировать агента').click()
    await page.locator('.builder-grid').waitFor()
    await check('agent-' + width)
    await close()
    await openSidebar()
    await sidebar.locator('.create-agent').click()
    await page.locator('.builder-grid').waitFor()
    await check('create-' + width, false)
    await page.getByLabel('Имя агента').fill('Дот')
    await by('Изменить аватар').click()
    await check('gallery-' + width)
    await by('Открыть редактор персонажа').click()
    await check('editor-' + width)
    for (const label of ['Глаза', 'Очки', 'Аксессуары', 'Текстуры']) {
      await by(label).click()
      await check(label + '-' + width, false)
    }
    await by('Назад').click()
    await close()
    await close()
    await openSidebar()
    await sidebar.locator('.group-button').click()
    assert.deepEqual(errors, [])
    console.log('Electron layout, navigation and dialogs OK at ' + width + 'px')
  }
} finally {
  await app?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
