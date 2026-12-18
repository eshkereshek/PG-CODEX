import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { _electron } from 'playwright-core'
import electron from 'electron'

if (!['win32', 'darwin'].includes(process.platform)) process.exit(0)
const profile = await mkdtemp(join(tmpdir(), 'pg-release-ui-'))
const home = join(profile, 'home')
const downloads = join(profile, 'downloads')
let app
try {
  await mkdir(home)
  await mkdir(downloads)
  const data = 'simulated installer'
  const name = 'Pagrysha-Codex-99.0.0-' + (process.platform === 'win32' ? 'win-x64.exe' : 'mac-arm64.dmg')
  const asset = {
    name, size: data.length, digest: 'sha256:' + createHash('sha256').update(data).digest('hex'),
    state: 'uploaded', browser_download_url: 'https://github.com/eshkereshek/PG-CODEX/releases/download/v99.0.0/' + name,
  }
  app = await _electron.launch({
    executablePath: electron, args: ['--user-data-dir=' + profile, '.'], env: { ...process.env, CODEX_HOME: home },
  })
  await app.evaluate(({ app, shell }, { asset, data, downloads }) => {
    app.setPath('downloads', downloads)
    globalThis.calls = { loads: 0, opened: 0 }
    shell.openPath = async () => { globalThis.calls.opened++; return '' }
    globalThis.fetch = async url => {
      if (url === asset.browser_download_url) {
        globalThis.calls.loads++
        return { ok: true, url, body: [Buffer.from(data)] }
      }
      if (!url.endsWith('PG-CODEX/releases/latest')) throw Error('Unexpected request')
      return Response.json({ tag_name: 'v99.0.0', body: 'Тест нового релиза', assets: [asset] })
    }
  }, { asset, data, downloads })
  const page = await app.firstWindow()
  const button = name => page.getByRole('button', { name, exact: true })
  const counts = () => app.evaluate(() => globalThis.calls)
  const ready = button('Обновление готово v99.0.0')
  await ready.waitFor({ timeout: 16000 })
  assert.deepEqual(await counts(), { loads: 1, opened: 0 })
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await ready.click()
  await page.getByText('Тест нового релиза').waitFor()
  await button('Позже').click()
  assert.deepEqual(await counts(), { loads: 1, opened: 0 })
  if (process.env.PAGRYSHA_SCREENSHOTS) {
    await page.waitForTimeout(300)
    await page.screenshot({path: join(process.env.PAGRYSHA_SCREENSHOTS, 'update-button.png')})
  }
  await ready.click()
  await button('Открыть установщик').click()
  await page.getByText('В «Загрузках» сохранён ' + name).waitFor()
  assert.deepEqual(await counts(), { loads: 1, opened: 1 })
  assert.equal(await readFile(join(downloads, name), 'utf8'), data)
  console.log('Background update UI, non-blocking startup, postpone, cached installer and explicit handoff OK')
} finally {
  await app?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
