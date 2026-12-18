const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')
const { execFile } = require('node:child_process')
const { check } = require('./storage.cjs')

const exec = promisify(execFile)
const groups = {
  video: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mpg', 'mpeg', 'mts', 'm2ts'],
  image: ['png', 'jpg', 'jpeg', 'webp'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'],
  subtitles: ['srt', 'vtt'],
}
const ignored = new Set(['node_modules', 'dist', 'build', 'release', 'vendor', '__pycache__', 'venv', 'system volume information', '$recycle.bin'])
const extOf = file => path.extname(file).toLowerCase().slice(1)
function kindOf(file) {
  return Object.keys(groups).find(k => groups[k].includes(extOf(file)))
}

// Only normal files, no hidden folders, junctions, symbolic links or directory escapes.
async function sources(cwd, files = [], query = '', previous = '') {
  const root = await fs.realpath(cwd)
  const rows = new Map()
  const queue = [root]
  let visited = 0
  async function add(file, attached) {
    const kind = kindOf(file)
    if (!kind || rows.has(file)) return
    const stat = await fs.lstat(file).catch(() => null)
    if (!stat?.isFile() || !stat.size) return
    const real = await fs.realpath(file).catch(() => null)
    if (!real || (!attached && path.relative(real, file) !== '') || rows.has(real)) return
    const name = path.basename(real)
    const label = attached ? name : path.relative(root, real).split(path.sep).join('/')
    const recent = previous.includes(name)
    if (!attached && /^output\/videos\//i.test(label) && !recent && !query.includes(name)) return
    rows.set(real, { name, path: real, label, size: stat.size, mtime: stat.mtimeMs, kind, attached, recent })
  }
  for (const f of files) if (f.path) await add(f.path, true)
  while (queue.length && visited < 20000 && rows.size < 1200) {
    const dir = queue.shift()
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const item of entries) {
      if (++visited > 20000 || rows.size >= 1200) break
      if (item.name.startsWith('.') || item.isSymbolicLink() || /[\0-\x1f]/.test(item.name)) continue
      const file = path.join(dir, item.name)
      if (item.isDirectory() && !ignored.has(item.name.toLowerCase())) {
        if (queue.length < 2000 && path.relative(root, file).split(path.sep).length <= 10) queue.push(file)
      } else if (item.isFile()) await add(file, false)
    }
  }
  const keywords = [...new Set(query.toLowerCase().match(/[\p{L}\d]{3,}/gu))].slice(0, 60)
  const rank = s => (s.attached ? 500 : 0) + (s.recent ? 40 : 0) + (s.kind === 'video' ? 5 : 0) +
    (query.toLowerCase().includes(s.name.toLowerCase()) ? 200 : 0) +
    keywords.filter(w => s.label.toLowerCase().includes(w)).length * 10
  return [...rows.values()].map(s => ({ ...s, rank: rank(s) }))
    .sort((a, b) => b.rank - a.rank || b.mtime - a.mtime)
}

// Do not let a renamed playlist instruct a local decoder to fetch nested files or URLs.
function input(file) {
  const ext = extOf(file)
  const format = {
    mp4: 'mov', m4v: 'mov', mov: 'mov', m4a: 'mov', webm: 'matroska', mkv: 'matroska',
    mpg: 'mpeg', mts: 'mpegts', m2ts: 'mpegts', opus: 'ogg',
    jpg: 'image2', jpeg: 'image2', webp: 'image2', png: 'image2',
  }[ext] || ext
  check(kindOf(file) && path.isAbsolute(file))
  return ['-protocol_whitelist', 'file', '-f', format, ...(format === 'image2' ? ['-pattern_type', 'none'] : []), '-i', file]
}

async function probe(binary, source, signal) {
  const { path: file, kind } = source
  if (kind === 'subtitles') return {}
  signal.throwIfAborted()
  const { stderr } = await exec(binary, ['-nostdin', '-hide_banner', ...input(file)], {
    windowsHide: true, signal, timeout: 10000, maxBuffer: 150000,
  }).catch(e => e) // A metadata-only invocation exits with "no output file specified".
  signal.throwIfAborted()
  const duration = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr)
  const dimensions = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr)
  const seconds = duration && Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
  return {
    ...(seconds && { seconds: Math.round(seconds * 100) / 100 }),
    ...(dimensions && { width: Number(dimensions[1]), height: Number(dimensions[2]) }),
    sound: /Stream .+Audio:/.test(stderr),
  }
}

async function catalogue(binary, cwd, request, signal) {
  const history = request.history.slice(-4).map(row => row.text).join(' ')
  const all = await sources(cwd, request.files, request.text, history)
  const selected = all.slice(0, 65)
  for (const kind of Object.keys(groups)) {
    for (const source of all.filter(s => s.kind === kind).slice(0, 3)) {
      if (!selected.includes(source)) selected.push(source)
    }
  }
  // Inspect the highest-priority sources first and defer probing the rest until selected.
  for (let i = 0; i < Math.min(12, selected.length); i += 3) {
    await Promise.all(selected.slice(i, Math.min(i + 3, 12)).map(async s => { s.info = await probe(binary, s, signal) }))
  }
  return selected.map((source, i) => ({ ...source, id: i + 1 }))
}

// An optional contact sheet gives the model visual context without uploading entire source files.
async function contactSheet(binary, items, dir, signal) {
  const sharp = require('sharp')
  const sources = items.filter(s => s.kind === 'video' || s.kind === 'image').slice(0, 6)
  const layers = []
  let row = 0
  for (const source of sources) {
    const times = source.kind === 'video' && source.info?.seconds ? [.1, .5, .85].map(t => t * source.info.seconds) : [0]
    const before = layers.length
    for (const [i, time] of times.entries()) {
      signal.throwIfAborted()
      const args = ['-v', 'error', '-nostdin', ...(time ? ['-ss', String(time)] : []), ...input(source.path),
        '-frames:v', '1', '-vf', 'scale=300:182:force_original_aspect_ratio=decrease,pad=300:182:(ow-iw)/2:(oh-ih)/2',
        '-f', 'image2pipe', '-vcodec', 'mjpeg', '-']
      const data = await exec(binary, args, { encoding: 'buffer', signal, windowsHide: true, timeout: 9000 }).catch(() => null)
      if (data?.stdout?.length) layers.push({ input: data.stdout, left: 60 + i * 303, top: row * 186 })
    }
    if (layers.length === before) continue
    const id = Buffer.from(`<svg width="60" height="180"><text x="8" y="95" font-family="Arial" font-size="24" fill="white">#${source.id}</text></svg>`)
    layers.push({ input: id, left: 0, top: row++ * 186 })
  }
  if (!row) return
  const file = path.join(dir, 'frames.jpg')
  await sharp({ create: { width: 970, height: row * 186, channels: 3, background: '#191919' } }).composite(layers).jpeg().toFile(file)
  return file
}

module.exports = { sources, catalogue, input, probe, contactSheet }
