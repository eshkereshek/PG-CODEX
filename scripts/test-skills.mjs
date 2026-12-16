import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { _electron } from 'playwright-core'
import electron from 'electron'

const profile = await mkdtemp(join(tmpdir(), 'pagrysha-skills-'))
const binary = process.env.PAGRYSHA_TEST_BINARY
let app
try {
  app = await _electron.launch({
    executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])],
    env: { ...process.env, CODEX_HOME: join(profile, 'codex') },
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const toggle = name => page.getByRole('switch', { name, exact: true })
  const waitSwitch = (name, enabled) => toggle(name).and(
    page.locator(`[aria-checked="${enabled}"]:not(:disabled)`)
  ).waitFor()
  const inspect = () => page.evaluate(() => window.desktop.skills.read())
  const edit = patch => page.evaluate(request => window.desktop.skills.edit(request), patch)
  const openSkills = async () => {
    await page.locator('.sidebar-bottom button').last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Навыки', exact: true }).click()
    await page.locator('.skills-panel [role=switch]').first().waitFor()
  }
  const { defaultFolder, cwd } = await page.evaluate(() => window.desktop.preferences.read())
  assert.equal(cwd, defaultFolder)
  const root = await realpath(profile)
  assert.ok((await realpath(defaultFolder)).startsWith(root + sep))
  await page.evaluate(() => window.desktop.preferences.resetFolder())
  const file = join(defaultFolder, 'AGENTS.md')
  const initial = await readFile(file, 'utf8')
  const [builtin] = await inspect()
  assert.equal(builtin.name, 'Живой текст (Анти-ИИ фильтр)')
  assert.ok(builtin.builtin && builtin.enabled && initial.includes(builtin.text))

  // User notes on both sides of the managed block must survive every rewrite.
  const before = '# Правила моего проекта\r\n\r\nНазывай меня по имени.\r\n\r\n'
  const after = '\r\n\r\n## Моя заметка\r\nСохраняй **выделение** и [ссылки](https://example.org/).'
  await writeFile(file, before + initial + after)
  const custom = 'Короткая сводка'
  const rule = 'Начинай сводку с трёх новых фактов за последние сутки.'
  const renamed = 'Сводка с источниками'
  const revised = 'Добавляй название издания и ссылку к каждому факту.'
  const verify = async (writingEnabled, expectedRule) => {
    const contents = await readFile(file, 'utf8')
    assert.ok(contents.includes(before) && contents.includes(after), 'User notes in AGENTS.md changed')
    for (const text of [builtin.text, rule, revised]) {
      const active = text === builtin.text ? writingEnabled : text === expectedRule
      assert.equal(contents.split(text).length - 1, Number(active), 'Unexpected rule in AGENTS.md: ' + text)
    }
  }

  await openSkills()
  await waitSwitch(builtin.name, true)
  assert.equal(await page.locator('.skills-panel .skill-rule').innerText(), builtin.text)
  assert.equal(await page.locator('.skills-panel .skill-actions').count(), 0)
  await assert.rejects(edit({ op: 'delete', id: builtin.id }))
  await assert.rejects(edit({ op: 'save', id: builtin.id, name: custom, text: rule }))
  await assert.rejects(edit({ op: 'save', name: custom, text: 'x'.repeat(4001) }))
  await assert.rejects(edit({ op: 'save', name: custom, text: '<!-- pagrysha -->' }))

  const nameInput = page.getByLabel('Название навыка', { exact: true })
  const textInput = page.getByRole('textbox', { name: 'Текст навыка', exact: true })
  await button('Создать навык').click()
  assert.ok(await button('Сохранить').isDisabled())
  await nameInput.fill(custom)
  await textInput.fill(rule)
  await button('Сохранить').click()
  await waitSwitch(custom, true)
  await verify(true, rule)
  await assert.rejects(edit({ op: 'save', name: custom.toUpperCase(), text: revised }))
  await toggle(custom).click()
  await waitSwitch(custom, false)
  await verify(true)
  await toggle(builtin.name).click()
  await waitSwitch(builtin.name, false)
  await verify(false)
  await page.reload()
  await openSkills()
  await waitSwitch(custom, false)
  await waitSwitch(builtin.name, false)
  await button(`Изменить навык «${custom}»`).click()
  assert.equal(await textInput.inputValue(), rule)
  await nameInput.fill(renamed)
  await textInput.fill(revised)
  await button('Сохранить').click()
  await waitSwitch(renamed, false)
  await verify(false)
  await toggle(renamed).click()
  await waitSwitch(renamed, true)
  await verify(false, revised)
  await toggle(builtin.name).click()
  await waitSwitch(builtin.name, true)
  await verify(true, revised)
  await page.locator('.skill-summary').filter({ hasText: renamed }).click()
  await page.getByText(revised, { exact: true }).waitFor()
  if (process.env.PAGRYSHA_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.PAGRYSHA_SCREENSHOTS, 'skills.png') })
  }

  const remove = button(`Удалить навык «${renamed}»`)
  await remove.click()
  await button('Отмена').click()
  await waitSwitch(renamed, true)
  await verify(true, revised)
  await remove.click()
  await button('Удалить').click()
  await page.locator('.skills-panel [role=switch]').nth(1).waitFor({ state: 'detached' })
  assert.deepEqual(await inspect(), [builtin])
  await verify(true)
  assert.deepEqual(errors, [])
  console.log('Skill creation, validation, toggles, reload, edit, deletion and AGENTS.md preservation OK')
} finally {
  await app?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
