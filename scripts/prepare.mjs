import { createHash } from 'node:crypto'
import { statSync, createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile, rename, copyFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { unzipSync } from 'fflate'
import { pack } from 'tar-stream'
import sharp from 'sharp'
import ts from 'typescript'

const preload = ts.transpileModule(await readFile('electron/preload.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
await writeFile('electron/preload.cjs', preload.outputText)

// Cache the Russian acoustic model locally. No microphone data goes to a server in Electron.
const dir = 'public/speech'
const name = 'vosk-model-small-ru-0.22'
const target = `${dir}/ru-0.22.tar.gz`
const sha256 = '961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4'
await mkdir(dir, { recursive: true })
await mkdir('build', { recursive: true })
await sharp('public/mark.svg').resize(1024, 1024).png().toFile('build/icon.png')
await copyFile('build/icon.png', 'public/icon.png')
// Serve the Emscripten worker from its own file so it doesn't inherit the
// renderer's restriction on dynamic JS. The renderer never needs eval.
const vosk = await readFile('node_modules/vosk-browser/dist/vosk.js', 'utf8')
const packed = /var WorkerFactory = createBase64WorkerFactory\('([^']+)', null, false\);/.exec(vosk)
if (!packed) throw new Error('Unsupported vosk-browser worker format')
await writeFile(dir + '/worker.js', Buffer.from(packed[1], 'base64'))
await writeFile(dir + '/vosk.js', vosk.replace(packed[0],
  "function WorkerFactory(options) { return new Worker('./speech/worker.js', options) }"))

async function getModel() {
  if (process.env.PAGRYSHA_VOSK_ZIP) return readFile(process.env.PAGRYSHA_VOSK_ZIP)
  console.log('Downloading Russian speech model (45 MB)…')
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`https://alphacephei.com/vosk/models/${name}.zip`, { signal: AbortSignal.timeout(120000) })
      if (!res.ok) throw new Error(`Model download failed (${res.status})`)
      return Buffer.from(await res.arrayBuffer())
    } catch (error) {
      if (attempt === 3) throw error
    }
  }
}

if (!(statSync(target, { throwIfNoEntry: false })?.size > 40_000_000)) {
  const zip = await getModel()
  if (createHash('sha256').update(zip).digest('hex') !== sha256) throw new Error('Invalid Vosk model checksum')
  const archive = pack()
  const done = pipeline(archive, createGzip(), createWriteStream(target + '.tmp'))
  for (const [path, bytes] of Object.entries(unzipSync(zip))) {
    const type = path.endsWith('/') ? 'directory' : 'file'
    archive.entry({ name: path.replace(name, 'model'), type, mtime: new Date(0) }, Buffer.from(bytes))
  }
  archive.finalize()
  await done
  if (statSync(target + '.tmp').size < 40_000_000) throw new Error('Incomplete model archive')
  await rename(target + '.tmp', target)
}
