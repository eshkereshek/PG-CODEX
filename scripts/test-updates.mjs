import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { Updates, newer } from '../electron/updates.cjs'
import { checkArm64, prepare, replace } from './mac-update.cjs'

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
    let version = '1.5.0', requests = 0, quits = 0, runs = 0
    const app = { getVersion: () => version, getPath: key => key === 'exe' ? join(folder, 'Pagrysha Codex.exe') : folder, quit() { quits++ } }
    const updater = new Updates(app, shell, platform)
    global.fetch = async () => ({ status: 404 })
    assert.equal((await updater.check()).available, false)
    global.fetch = async address => {
      if (address === url) {
        requests++
        return { ok: true, url, body: [bytes.subarray(0, 3), bytes.subarray(3)] }
      }
      assert.equal(address, 'https://api.github.com/repos/eshkereshek/PG-CODEX/releases/latest')
      return Response.json({ tag_name: 'v1.6.0', assets: [asset], body: 'Изменения' })
    }
    assert.equal((await updater.check()).ready, true)
    await assert.rejects(updater.install('v1.7.0'))
    const progress = []
    await updater.prepare('v1.6.0', n => progress.push(n))
    assert.deepEqual(progress, [25, 99, 100])
    assert.equal(opened + quits, 0)
    assert.equal(await updater.install('v1.6.0'), name)
    assert.equal(requests, 1)
    const cached = join(folder, 'updates', name)
    await writeFile(cached, Buffer.alloc(bytes.length))
    await updater.prepare('v1.6.0')
    assert.equal(requests, 2)
    assert.deepEqual(await readFile(cached), bytes)
    if (platform === 'win32') {
      app.isPackaged = true
      await writeFile(join(folder, 'Uninstall Pagrysha Codex.exe'), 'test')
      assert.equal((await updater.check()).restart, true)
      updater.runInstaller = async exe => {
        assert.deepEqual(await readFile(exe), bytes)
        runs++
      }
      await assert.rejects(updater.install('v1.6.0', undefined, () => false), /активных задач/)
      assert.equal(runs + quits, 0)
      assert.equal(await updater.install('v1.6.0'), '')
      assert.deepEqual([runs, quits], [1, 1])
      assert.equal(requests, 2)
    }
    asset.digest = 'sha256:' + '0'.repeat(64)
    await updater.check()
    await assert.rejects(updater.install('v1.6.0'), /Проверка файла/)
    asset.browser_download_url = 'https://example.org/' + name
    assert.equal((await updater.check()).ready, false)
    assert.equal(opened, 1)
    version = '1.6.0'
    await updater.clean()
    await assert.rejects(readFile(cached), { code: 'ENOENT' })
    assert.deepEqual(await readFile(join(folder, name)), bytes)
  }
  console.log('Release checks, background staging, progress, cache tampering, SHA-256, restart guard, installer handoff and cleanup OK')
  const binary = join(folder, 'Mach-O')
  await writeFile(binary, Buffer.from('cffaedfe0c000001', 'hex'))
  await checkArm64(binary)
  await writeFile(binary, Buffer.from('cffaedfe07000001', 'hex'))
  await assert.rejects(checkArm64(binary), /arm64/)
  await writeFile(binary, 'short')
  await assert.rejects(checkArm64(binary), /arm64/)
  const bundle = join(folder, 'Pagrysha Codex.app')
  const stage = await mkdtemp(join(folder, '.pagrysha-'))
  const next = join(stage, 'Pagrysha Codex.app')
  await mkdir(bundle)
  await mkdir(next)
  await writeFile(join(bundle, 'version'), 'old')
  await writeFile(join(next, 'version'), 'new')
  const launched = []
  await assert.rejects(replace(bundle, stage, async (file, arg) => {
    launched.push(await readFile(join(file, 'version'), 'utf8'))
    if (arg) throw Error('OS rejected launch')
  }), /rejected launch/)
  assert.deepEqual(launched, ['new', 'old'])
  assert.equal(await readFile(join(bundle, 'version'), 'utf8'), 'old')
  await replace(bundle, stage, async (file, arg) => {
    assert.ok(arg.startsWith('--pagrysha-update='))
    assert.equal(await readFile(join(file, 'version'), 'utf8'), 'new')
  }, async () => true)
  await assert.rejects(readFile(join(stage, 'Previous.app', 'version')), { code: 'ENOENT' })
  console.log('Mac bundle handoff and rollback on refused launch OK')
  if (process.platform === 'darwin' && process.argv[2]) {
    const version = JSON.parse(await readFile('package.json', 'utf8')).version
    await prepare(resolve(process.argv[2]), version, folder)
    console.log('DMG mount, staging, bundle ID, version, architecture and signature check OK')
  }
} finally {
  global.fetch = original
  await rm(folder, { recursive: true, force: true })
}
