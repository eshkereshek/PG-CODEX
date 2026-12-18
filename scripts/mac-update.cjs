// Run from the installed bundle, never from the downloaded image. Only the
// explicit restart action starts the helper. No shell, sudo or xattr changes.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { setTimeout: sleep } = require('node:timers/promises')
const run = promisify(execFile)
const name = 'Pagrysha Codex.app'
const marker = '--pagrysha-update='
const exe = 'Contents/MacOS/Pagrysha Codex'

async function destination() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return
  const bundle = path.resolve(process.execPath, '../../..')
  const parent = path.dirname(bundle)
  if (path.basename(bundle) !== name || process.execPath !== path.join(bundle, exe) ||
    !['/Applications', path.join(os.homedir(), 'Applications')].includes(parent)) return
  try {
    if (await fs.realpath(bundle) !== bundle || (await fs.stat(bundle)).uid !== process.getuid()) return
    await fs.access(parent, fs.constants.W_OK)
    return bundle
  } catch { return }
}

// The release workflow ships a single arm64 slice. Reading the Mach-O
// header avoids a runtime dependency on Xcode's lipo command.
async function checkArm64(file) {
  const handle = await fs.open(file, 'r')
  try {
    const header = Buffer.alloc(8)
    const { bytesRead } = await handle.read(header, 0, header.length, 0)
    // MH_MAGIC_64 followed by CPU_TYPE_ARM | CPU_ARCH_ABI64.
    if (bytesRead !== 8 || header.readUInt32LE(0) !== 0xfeedfacf || header.readUInt32LE(4) !== 0x0100000c) {
      throw Error('Expected an arm64 executable')
    }
  } finally { await handle.close() }
}

async function prepare(dmg, version, parent) {
  const stage = await fs.mkdtemp(path.join(parent, '.pagrysha-'))
  const mount = path.join(stage, 'disk')
  const next = path.join(stage, name)
  try {
    await fs.mkdir(mount)
    await run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg], { timeout: 90000 })
    try {
      const source = path.join(mount, name)
      if (!(await fs.lstat(source)).isDirectory()) throw Error('Missing application')
      await run('/usr/bin/ditto', [source, next], { timeout: 120000 })
    } finally { await run('/usr/bin/hdiutil', ['detach', mount], { timeout: 30000 }) }
    await fs.rmdir(mount).catch(() => {})
    const plist = path.join(next, 'Contents/Info.plist')
    const values = { CFBundleIdentifier: 'studio.pagrysha.codex', CFBundleShortVersionString: version, CFBundleExecutable: 'Pagrysha Codex' }
    for (const [key, expected] of Object.entries(values)) {
      const { stdout } = await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', plist])
      if (stdout.trim() !== expected) throw Error('Unexpected bundle metadata')
    }
    await checkArm64(path.join(next, exe))
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', next], { timeout: 60000 })
    return stage
  } catch (e) {
    // Never descend into a disk image that could still be mounted.
    await fs.rm(next, { recursive: true, force: true }).catch(() => {})
    await fs.rmdir(mount).catch(() => {})
    await fs.rmdir(stage).catch(() => {})
    throw e
  }
}

// Both renames stay on the same volume. Restore the original bundle if the
// second rename or Launch Services fails. Only discard it after a confirmed boot.
async function replace(bundle, stage, launch, booted) {
  const previous = path.join(stage, 'Previous.app')
  const next = path.join(stage, name)
  try { await fs.rename(bundle, previous) }
  catch (e) { await launch(bundle); throw e }
  try {
    await fs.rename(next, bundle)
    try { await launch(bundle, marker + path.basename(stage)) }
    catch (e) { await fs.rename(bundle, next); throw e }
  } catch (e) {
    await fs.rename(previous, bundle)
    await launch(bundle)
    throw e
  }
  if (await booted()) {
    await fs.rm(previous, { recursive: true })
    await fs.unlink(path.join(stage, 'ready')).catch(() => {})
    await fs.rmdir(stage).catch(() => {})
  }
}

async function confirmLaunch() {
  const arg = process.argv.find(a => a.startsWith(marker))
  if (!arg) return
  const id = arg.slice(marker.length)
  const bundle = await destination()
  if (!bundle || !/^\.pagrysha-[A-Za-z0-9]{6}$/.test(id)) return
  const stage = path.join(path.dirname(bundle), id)
  if (await fs.realpath(stage) === stage && (await fs.stat(stage)).uid === process.getuid()) {
    await fs.writeFile(path.join(stage, 'ready'), '', { flag: 'wx' })
  }
}

async function handoff(dmg, version, canQuit) {
  const bundle = await destination()
  if (!bundle) throw Error('Manual installation required')
  const stage = await prepare(dmg, version, path.dirname(bundle))
  try {
    if (!canQuit()) throw Error('Active tasks')
    const child = spawn(process.execPath, [__filename, stage, String(process.pid)], {
      cwd: '/', detached: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    await new Promise((resolve, reject) => {
      const fail = () => { clearTimeout(timer); reject(Error('Updater unavailable')) }
      const timer = setTimeout(() => { child.kill(); fail() }, 10000)
      child.once('error', fail)
      child.once('exit', fail)
      child.once('message', msg => {
        if (msg !== 'ready' || !canQuit()) { child.kill(); fail(); return }
        clearTimeout(timer)
        child.send('install', error => {
          if (error) { fail(); return }
          if (child.connected) child.disconnect()
          child.unref()
          resolve()
        })
      })
    })
  } catch (e) {
    await fs.rm(path.join(stage, name), { recursive: true, force: true }).catch(() => {})
    await fs.rmdir(stage).catch(() => {})
    throw e
  }
}

async function finish() {
  const bundle = await destination()
  const [stage, pid] = process.argv.slice(2)
  if (!process.send || !bundle || !/^\d+$/.test(pid) || path.dirname(stage) !== path.dirname(bundle) ||
    !/^\.pagrysha-[A-Za-z0-9]{6}$/.test(path.basename(stage)) || await fs.realpath(stage) !== stage ||
    (await fs.stat(stage)).uid !== process.getuid()) throw Error('Invalid update context')
  const permit = new Promise(resolve => process.once('message', resolve))
  process.send('ready')
  if (await permit !== 'install') return
  for (let i = 0; i < 180; i++) {
    await sleep(250)
    try { process.kill(Number(pid), 0) }
    catch (e) {
      if (e.code !== 'ESRCH') throw e
      const env = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      return replace(bundle, stage, (file, arg) =>
        run('/usr/bin/open', ['-n', file, ...(arg ? ['--args', arg] : [])], { env }), async () => {
        for (let i = 0; i < 120; i++) {
          if (await fs.stat(path.join(stage, 'ready')).catch(() => null)) return true
          await sleep(500)
        }
        return false
      })
    }
  }
}

if (require.main === module) finish().catch(() => { process.exitCode = 1 })
module.exports = { destination, checkArm64, prepare, replace, handoff, confirmLaunch }
