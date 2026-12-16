import { _electron } from 'playwright-core'
import electron from 'electron'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parse } from 'smol-toml'
import assert from 'node:assert/strict'
import { Connectors, searchArgs } from '../electron/connectors.cjs'

function overrides(servers, enabled) {
  const args = searchArgs(servers, enabled)
  assert.equal(args.length % 2, 0)
  const lines = []
  for (let i = 0; i < args.length; i += 2) {
    assert.equal(args[i], '-c')
    lines.push(args[i + 1])
  }
  return structuredClone(parse(lines.join('\n')).mcp_servers || {})
}
const ddg = { command: 'npx', args: ['-y', '@oevortex/ddg_search@latest'], startup_timeout_sec: 60, enabled: true }
assert.deepEqual(overrides([], true), { pagrysha_ddg: ddg })
assert.deepEqual(overrides([], false), {})
assert.ok(searchArgs([], true, 'cache').includes('mcp_servers.pagrysha_ddg.env.NPM_CONFIG_CACHE="cache"'))
assert.deepEqual(searchArgs([{name: 'pagrysha_ddg', kind: 'ddg', enabled: false}], true, 'cache'), [])
assert.deepEqual(overrides([{ name: 'pagrysha_ddg', enabled: false }], true), {})
assert.deepEqual(overrides([{ name: 'external' }, { name: 'pagrysha_web' }], false), { pagrysha_web: { enabled: false } })
for (const search of ['tavily', 'brave']) {
  const searchOnly = new Connectors('.', { read: () => assert.fail('Disabled search must not request API keys') })
  searchOnly.read = async () => ({ servers: [{ name: 'pagrysha_web', kind: 'web', enabled: true, search }] })
  assert.deepEqual(await searchOnly.environment('codex', false), {})
}

const profile = await mkdtemp(join(tmpdir(), 'pagrysha-test-'))
const home = join(profile, 'codex')
const file = join(home, 'config.toml')
const binary = process.env.PAGRYSHA_TEST_BINARY
const app = await _electron.launch({
  executablePath: binary || electron, args: ['--user-data-dir=' + profile, ...(binary ? [] : ['.'])],
  env: { ...process.env, CODEX_HOME: home },
})
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(7500)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const toggle = name => page.getByRole('switch', { name, exact: true })
  const toml = async () => structuredClone(parse(await readFile(file, 'utf8')).mcp_servers)
  const inspect = async () => page.evaluate(() => window.desktop.connectors.read())
  const waitSwitch = (name, value) => page.locator(`[role=switch][aria-label="${name}"][aria-checked="${value}"]:not(:disabled)`).waitFor()
  const shot = async name => {
    if (!process.env.PAGRYSHA_SCREENSHOTS) return
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(process.env.PAGRYSHA_SCREENSHOTS, name + '.png') })
  }
  await page.locator('.sidebar-bottom button').last().click()
  await click('Коннекторы MCP')
  await waitSwitch('Web Search / Fetch', false)
  await waitSwitch('DuckDuckGo Search MCP', true)
  await waitSwitch('You.com Free Search MCP', false)
  assert.equal((await inspect()).path, file)
  assert.equal((await inspect()).servers.some(s => s.name === 'pagrysha_ddg' || s.name === 'pagrysha_you'), false)
  await shot('mcp')
  await toggle('DuckDuckGo Search MCP').click()
  await waitSwitch('DuckDuckGo Search MCP', false)
  assert.deepEqual((await toml()).pagrysha_ddg, { ...ddg, enabled: false })
  assert.deepEqual(overrides((await inspect()).servers, true), {})
  await toggle('DuckDuckGo Search MCP').click()
  await waitSwitch('DuckDuckGo Search MCP', true)
  assert.deepEqual((await toml()).pagrysha_ddg, ddg)
  await toggle('You.com Free Search MCP').click()
  await waitSwitch('You.com Free Search MCP', true)
  assert.deepEqual((await toml()).pagrysha_you, { url: 'https://api.you.com/mcp/free', startup_timeout_sec: 60, enabled: true })
  await toggle('Web Search / Fetch').click()
  await waitSwitch('Web Search / Fetch', true)
  assert.equal((await toml()).pagrysha_web.enabled, true)
  assert.deepEqual(overrides((await inspect()).servers, false), {
    pagrysha_ddg: { enabled: false }, pagrysha_you: { enabled: false }, pagrysha_web: { enabled: false },
  })
  await toggle('You.com Free Search MCP').click()
  await waitSwitch('You.com Free Search MCP', false)
  assert.equal((await toml()).pagrysha_you.enabled, false)
  console.log('Free search defaults, explicit config changes and per-run overrides OK')
  await toggle('Web Search / Fetch').click()
  await waitSwitch('Web Search / Fetch', false)
  assert.equal((await toml()).pagrysha_web.enabled, false)

  const preamble = '# Preserved\r\n[mcp_servers.existing]\r\ncommand = "external"\r\n[mcp_servers.existing.env]\r\nEXAMPLE = "hidden-sample"\r\n'
  await writeFile(file, preamble + await readFile(file, 'utf8'))
  await assert.rejects(page.evaluate(() => window.desktop.connectors.edit('old', { op: 'toggle', name: 'pagrysha_web', enabled: true })))
  assert.equal(JSON.stringify(await inspect()).includes('hidden-sample'), false)
  await click('Обновить список')
  await waitSwitch('existing', true)
  await toggle('Filesystem').click()
  await waitSwitch('Filesystem', true)
  assert.equal((await toml()).pagrysha_filesystem.args.at(-1), (await inspect()).cwd)
  const folder = join(profile, 'Папка знаний')
  await mkdir(folder)
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, folder)
  await page.evaluate(() => window.desktop.preferences.chooseFolder())
  assert.equal((await toml()).pagrysha_filesystem.args.at(-1), folder)
  const rules = await readFile(join(folder, 'AGENTS.md'), 'utf8')
  for (const text of ['Игорь', '390px', '1440px', 'Cash Organizer', 'ТКМ', 'Живой текст', 'Postmypost', 'Tribute', 'ЮKassa', 'Bizon365']) assert.ok(rules.includes(text), text)
  await click('Обновить список')
  await waitSwitch('Filesystem', true)
  await toggle('Google Calendar').click()
  const creds = join(profile, 'credentials.json')
  await writeFile(creds, '{}')
  await page.getByLabel('Файл OAuth · credentials.json', { exact: true }).fill(creds)
  await page.getByLabel('Файл токенов · tokens.json', { exact: true }).fill(join(profile, 'tokens.json'))
  await click('Сохранить')
  await waitSwitch('Google Calendar', true)
  assert.equal((await toml()).pagrysha_calendar.env.GOOGLE_OAUTH_CREDENTIALS, creds)
  await toggle('Google Calendar').click()
  await waitSwitch('Google Calendar', false)
  console.log('Config creation, revisions, presets and protected fields OK')

  const secret = 'sample-private-value-123456'
  await toggle('Postmypost MCP').click()
  await page.getByLabel('Postmypost API Key', { exact: true }).fill(secret)
  await click('Сохранить')
  await waitSwitch('Postmypost MCP', true)
  const post = (await toml()).pagrysha_postmypost
  assert.equal(post.url, 'https://mcp.postmypost.io/mcp')
  assert.equal(post.bearer_token_env_var, 'POSTMYPOST_TOKEN')
  assert.ok((await page.evaluate(() => window.desktop.connectors.keys())).postmypost)
  assert.ok(!(await readFile(file, 'utf8')).includes(secret))
  await toggle('Postmypost MCP').click()
  await waitSwitch('Postmypost MCP', false)
  await click('API-ключи')
  await shot('api')
  await click('Добавить ключ Tavily Search')
  await page.getByLabel('Ключ Tavily Search', { exact: true }).fill(secret)
  await click('Сохранить')
  await page.getByRole('button', { name: 'Удалить ключ Tavily Search', exact: true }).waitFor()
  await click('Коннекторы MCP')
  await waitSwitch('Web Search / Fetch', false)
  await click('Настроить Web Search / Fetch')
  await click('Tavily Search')
  await toggle('Включить сервер').click()
  await click('Сохранить')
  await waitSwitch('Web Search / Fetch', true)
  assert.deepEqual((await toml()).pagrysha_web.env_vars, ['TAVILY_API_KEY'])

  await click('Добавить свой MCP-сервер')
  await shot('add-mcp')
  await page.getByLabel('Имя сервера').fill('custom_test')
  await click('uvx')
  await page.getByLabel('Аргументы', { exact: false }).fill('mcp-server-fetch')
  await click('Добавить ENV')
  await page.getByLabel('Имя ENV').fill('EXAMPLE_TOKEN')
  await page.getByLabel('Значение ENV').fill(secret + '-local')
  await click('Сохранить')
  await waitSwitch('custom_test', true)
  assert.deepEqual((await toml()).custom_test.env_vars, ['EXAMPLE_TOKEN'])
  assert.equal((await readFile(file, 'utf8')).includes(secret), false)
  assert.ok((await readFile(file, 'utf8')).startsWith(preamble))
  assert.equal(JSON.stringify(await inspect()).includes(secret), false)
  assert.equal((await readFile(join(profile, 'connector-keys.bin'))).includes(Buffer.from(secret)), false)
  assert.equal(await page.evaluate(text => JSON.stringify(localStorage).includes(text), secret), false)
  await page.reload()
  await page.locator('.sidebar-bottom button').last().click()
  await click('Коннекторы MCP')
  await waitSwitch('custom_test', true)
  await click('Настроить custom_test')
  await click('Удалить')
  await page.getByRole('dialog').last().getByRole('button', { name: 'Удалить', exact: true }).click()
  await toggle('custom_test').waitFor({ state: 'detached' })
  assert.equal((await toml()).custom_test, undefined)
  await click('API-ключи')
  await click('Удалить ключ Tavily Search')
  await click('Удалить')
  await page.getByRole('button', { name: 'Добавить ключ Tavily Search' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Encrypted API and ENV, reload, custom MCP and removal OK')
} finally {
  await app.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
