import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import electron from 'electron'

const server = await createServer()
await server.listen()
server.printUrls()
const env = { ...process.env, PAGRYSHA_DEV_URL: server.resolvedUrls.local[0] }
delete env.ELECTRON_RUN_AS_NODE
const base = process.env.APPDATA || (process.platform === 'darwin'
  ? join(homedir(), 'Library', 'Application Support')
  : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))
const profile = join(base, 'Pagrysha Codex Dev')
const desktop = spawn(electron, ['--user-data-dir=' + profile, '.'], { env, stdio: 'inherit' })
desktop.once('exit', async (code) => {
  await server.close()
  process.exitCode = code ?? 0
})
process.on('SIGINT', () => desktop.kill())
process.on('SIGTERM', () => desktop.kill())
