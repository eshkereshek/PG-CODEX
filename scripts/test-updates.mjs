import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { Updates, newer } from '../electron/updates.cjs'

assert.ok(newer('v1.10.0', '1.9.9'))
for (const tag of ['v1.4.99', 'v1.5.0', 'v1.6.1-beta', 'v1.6.0/../file.exe']) assert.ok(!newer(tag, '1.5.0'))
const folder = await mkdtemp(join(tmpdir(), 'pagrysha-updates-'))
const original = global.fetch
try {
  for (const [platform, suffix] of [['darwin', 'mac-arm64.dmg'], ['win32', 'win-x64.exe']]) {
    const name = 'Pagrysha-Codex-1.6.0-' + suffix
    const url = 'https://github.com/eshkereshek/PG-CODEX/releases/download/v1.6.0/' + name
    const bytes = Buffer.from('fake payload')
    const asset = {
      name, browser_download_url: url, state: 'uploaded', size: bytes.length,
      digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
    }
    let opened = 0
    const shell = { openPath: async file => {
      assert.deepEqual(await readFile(file), bytes)
      opened++
      return ''
    } }
    const updater = new Updates({ getVersion: () => '1.5.0', getPath: () => folder }, shell, platform)
    global.fetch = async () => ({ status: 404 })
    assert.equal((await updater.check()).available, false)
    global.fetch = async address => {
      if (address === url) return { ok: true, url, body: [bytes] }
      assert.equal(address, 'https://api.github.com/repos/eshkereshek/PG-CODEX/releases/latest')
      return Response.json({ tag_name: 'v1.6.0', assets: [asset], body: 'Изменения' })
    }
    assert.equal((await updater.check()).ready, true)
    await assert.rejects(updater.install('v1.7.0'))
    assert.equal(await updater.install('v1.6.0'), name)
    asset.digest = 'sha256:' + '0'.repeat(64)
    await updater.check()
    await assert.rejects(updater.install('v1.6.0'), /Проверка файла/)
    asset.browser_download_url = 'https://example.org/' + name
    assert.equal((await updater.check()).ready, false)
    assert.equal(opened, 1)
  }
  console.log('Release comparison, asset URLs, downloads, SHA-256 and installer handoff OK')
} finally {
  global.fetch = original
  await rm(folder, { recursive: true, force: true })
}
