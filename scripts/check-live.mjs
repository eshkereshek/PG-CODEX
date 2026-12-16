import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron } from 'playwright-core'
import electron from 'electron'

// Opt-in only. Uses the user's normal Codex CLI login, but a fresh chat database.
const profile = await mkdtemp(join(tmpdir(), 'pagrysha-live-'))
const binary = process.env.PAGRYSHA_TEST_BINARY
const app = await _electron.launch({
  executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])],
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const status = await page.evaluate(() => window.desktop.codex.status())
  console.log('CLI', status.version, status.method)
  assert.ok(status.installed && status.authorized, 'Run codex login first.')
  const send = async (text, selector) => {
    const count = await page.locator('.agent-bubble').count()
    const field = page.getByRole('textbox', { name: 'Сообщение', exact: true })
    await field.fill(text)
    await field.press('Enter')
    await page.locator('.typing').waitFor()
    await page.locator('.live-trace summary').waitFor({ timeout: 12000 })
    await page.locator('.agent-bubble').nth(count).or(page.locator('.toast')).first().waitFor({ timeout: 120000 })
    if (await page.locator('.toast').count()) throw new Error(await page.locator('.toast').innerText())
    await page.locator('.typing').waitFor({ state: 'hidden' })
    const answers = (await page.locator('.agent-bubble .markdown').allTextContents()).slice(count)
    assert.ok(answers.length && answers.join(' ').match(selector), 'Expected the test reply to be rendered')
    await page.locator('.trace-toggle').last().click()
    const entries = page.locator('.agent-bubble').last().locator('.trace li')
    await entries.first().waitFor()
    const trace = await entries.allTextContents()
    assert.ok(trace.some(step => step.includes('завершена')))
    const agents = (await page.locator('.bubble-header > span').allTextContents()).slice(count)
    console.log('Rendered', agents, answers, trace.at(-1))
    return { trace, agents }
  }
  await page.locator('.contact').first().click()
  await send('Тест соединения. Ответь только словами «Иван на связи». Не используй инструменты и файлы.', /Иван на связи/i)
  await page.locator('.group-button').click()
  const routed = await send('Тест для бухгалтера по бюджету. Ответь только «Бюджет на связи». Не используй инструменты и файлы.', /Бюджет на связи/i)
  assert.deepEqual(routed.agents, ['Игорь'])
  assert.ok(routed.trace.some(s => s.includes('Подбор участников')) && !routed.trace.some(s => s.includes('недоступен')))
  const direct = await send('@Иван, ответь «Первый на связи». @Петя, ответь «Второй на связи». Не используй инструменты и файлы.', /Первый на связи/i)
  assert.deepEqual(direct.agents, ['Иван', 'Петя'])
  assert.ok(!direct.trace.some(s => s.includes('Подбор участников')))
  if (process.env.PAGRYSHA_SCREENSHOTS) {
    await page.locator('.trace-toggle').last().click()
    await page.waitForTimeout(500)
    await page.screenshot({path: join(process.env.PAGRYSHA_SCREENSHOTS, 'real-chat.png')})
  }
  if (process.env.PAGRYSHA_CHECK_SEARCH === '1') {
    await page.locator('.contact').first().click()
    const live = await send('Тест встроенного веб-поиска Codex. Найди официальную документацию Electron о shell.openExternal, дай ссылку на найденную страницу и краткий ответ. Локальные файлы не нужны.', /electronjs\.org|shell\.openExternal/i)
    assert.ok(live.trace.some(s => s.includes('Поиск в интернете') || s.includes('Инструмент MCP')))
    await page.locator('.agent-bubble').last().locator('a.web-chip[href*="electronjs.org"]').first().waitFor()
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
